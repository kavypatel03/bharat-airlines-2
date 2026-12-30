import { WorkflowRun, type IWorkflowRun, type IWorkflowStep } from '../models/WorkflowRun';
import { AutopilotState, type IDecisionInboxItem } from '../models/DecisionInbox';
import { AircraftTail } from '../models/Airworthiness';
import { FlightSchedule, type IFareBucket } from '../models/Commercial';
import { CrewMember, HiringJob, TrainingPlan } from '../models/CrewDuty';
import { TrafficRight } from '../models/TrafficRight';
import { JournalEntry } from '../models/DoubleEntryLedger';
import { SimulationClock } from '../models/SimulationClock';
import { postJournalEntry } from './doubleEntryEngine';
import { recordAuditEvent } from './auditEngine';
import type { DataLabel } from '../models/DataSource';

export interface WorkflowActor {
  userId?: string;
  role: string;
  fullName: string;
}

export interface WorkflowExecutionResult {
  workflowRun: IWorkflowRun;
  executionResult: string;
}

type WorkflowActionType = IWorkflowRun['type'];
type WorkflowHandler = (
  run: IWorkflowRun,
  item: IDecisionInboxItem,
  actor: WorkflowActor,
  simDate: Date
) => Promise<void>;

const FALLBACK_ROUTES: Array<{ originIata: string; destinationIata: string; flightNumber: string; durationHrs: number; baseFareINR: number }> = [
  { originIata: 'DEL', destinationIata: 'SIN', flightNumber: 'BH501', durationHrs: 5.5, baseFareINR: 18500 },
  { originIata: 'BOM', destinationIata: 'LHR', flightNumber: 'BH601', durationHrs: 9.25, baseFareINR: 39000 },
  { originIata: 'DEL', destinationIata: 'CDG', flightNumber: 'BH605', durationHrs: 8.75, baseFareINR: 42000 },
  { originIata: 'BOM', destinationIata: 'DXB', flightNumber: 'BH412', durationHrs: 3.25, baseFareINR: 12500 },
  { originIata: 'DEL', destinationIata: 'SYD', flightNumber: 'BH701', durationHrs: 12.2, baseFareINR: 54000 },
];

const DEFAULT_SEATS_BY_MODEL: Record<string, number> = {
  'A350-900': 300,
  'B787-9': 280,
  'B777-300ER': 350,
  'A320neo': 180,
  'A321neo': 210,
};

async function getSimDate(): Promise<Date> {
  const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).select('simTime').lean();
  return clock?.simTime ? new Date(clock.simTime) : new Date();
}

export async function pushMdUpdate(input: {
  source: string;
  severity: 'INFO' | 'ACTION_REQUIRED' | 'BLOCKED';
  title: string;
  message: string;
  workflowRunId?: string;
  dataLabel?: DataLabel;
}): Promise<void> {
  await AutopilotState.findOneAndUpdate(
    { singletonKey: 'AUTOPILOT' },
    {
      $setOnInsert: { singletonKey: 'AUTOPILOT', enabled: true, cycleCount: 0, totalMlBookings: 0, recentAgentLogs: [] },
      $push: {
        mdUpdates: {
          $each: [
            {
              at: new Date(),
              source: input.source,
              severity: input.severity,
              title: input.title,
              message: input.message,
              workflowRunId: input.workflowRunId,
              dataLabel: input.dataLabel ?? 'MANUAL',
            },
          ],
          $slice: -50,
        },
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
}

function buildFareBuckets(baseFareINR: number, seatsTotal: number): IFareBucket[] {
  const bizSeats = Math.max(4, Math.round(seatsTotal * 0.1));
  const peSeats = Math.max(6, Math.round(seatsTotal * 0.15));
  const ecoSeats = Math.max(10, seatsTotal - bizSeats - peSeats);
  const saverSeats = Math.round(ecoSeats * 0.35);
  const classicSeats = Math.round(ecoSeats * 0.4);
  const flexSeats = Math.max(1, ecoSeats - saverSeats - classicSeats);

  return [
    { code: 'ECO_SAVER', cabin: 'ECONOMY', fareINR: Math.round(baseFareINR), seatsAllocated: saverSeats },
    { code: 'ECO_CLASSIC', cabin: 'ECONOMY', fareINR: Math.round(baseFareINR * 1.18), seatsAllocated: classicSeats },
    { code: 'ECO_FLEX', cabin: 'ECONOMY', fareINR: Math.round(baseFareINR * 1.38), seatsAllocated: flexSeats },
    { code: 'PREM_ECO', cabin: 'PREMIUM_ECONOMY', fareINR: Math.round(baseFareINR * 1.95), seatsAllocated: peSeats },
    { code: 'BUSINESS', cabin: 'BUSINESS', fareINR: Math.round(baseFareINR * 3.4), seatsAllocated: bizSeats },
  ];
}

function getOrCreateStep(run: IWorkflowRun, name: string, agent: string): IWorkflowStep {
  const existing = run.steps.find((s) => s.name === name);
  if (existing) return existing;
  run.steps.push({ name, agent, status: 'PENDING', message: '' });
  return run.steps[run.steps.length - 1];
}

function markStepDone(step: IWorkflowStep, message: string, data?: Record<string, unknown>): void {
  step.status = 'DONE';
  step.message = message;
  step.finishedAt = new Date();
  if (data) step.data = data;
}

function markStepBlocked(step: IWorkflowStep, message: string, data?: Record<string, unknown>): void {
  step.status = 'BLOCKED';
  step.message = message;
  step.finishedAt = new Date();
  if (data) step.data = data;
}

async function checkCrewAndPlan(input: {
  runId: string;
  modelCode: string;
  baseAirportIata: string;
  simDate: Date;
}): Promise<{ blocked: boolean; missingRoles: Array<'CAPTAIN' | 'FIRST_OFFICER' | 'CABIN_CREW'>; reason: string }> {
  const requiredRoles: Array<'CAPTAIN' | 'FIRST_OFFICER' | 'CABIN_CREW'> = [
    'CAPTAIN',
    'FIRST_OFFICER',
    'CABIN_CREW',
  ];
  const missingRoles: Array<'CAPTAIN' | 'FIRST_OFFICER' | 'CABIN_CREW'> = [];

  for (const role of requiredRoles) {
    const qualified = await CrewMember.findOne({
      role,
      baseAirportIata: input.baseAirportIata.toUpperCase(),
      active: true,
      ratedModels: input.modelCode,
      medicalValidUntil: { $gt: input.simDate },
      licenceValidUntil: { $gt: input.simDate },
    }).lean();
    if (!qualified) missingRoles.push(role);
  }

  if (missingRoles.length === 0) {
    return {
      blocked: false,
      missingRoles: [],
      reason: `Qualified ${input.modelCode} crew verified at ${input.baseAirportIata} (Captain, First Officer, Cabin Crew).`,
    };
  }

  const readyDays = 20;
  const earliestReadyDate = new Date(input.simDate.getTime() + readyDays * 86_400_000);
  const reason = `No ${input.modelCode} rated ${missingRoles.join(', ')} at ${input.baseAirportIata}; training plan & hiring job created. Flights start after day ${readyDays}.`;

  const planCode = `TRN-${input.modelCode.replace(/[^A-Z0-9]/gi, '')}-${input.baseAirportIata}`.toUpperCase();
  await TrainingPlan.updateOne(
    { planCode },
    {
      $setOnInsert: {
        planCode,
        aircraftModel: input.modelCode,
        baseAirportIata: input.baseAirportIata.toUpperCase(),
        rolesNeeded: missingRoles,
        estimatedDays: readyDays,
        earliestReadyDate,
        triggerWorkflowRunId: input.runId,
        status: 'PLANNED',
        reason,
      },
    },
    { upsert: true }
  );

  for (const role of missingRoles) {
    const jobCode = `HIRE-${input.modelCode.replace(/[^A-Z0-9]/gi, '')}-${input.baseAirportIata}-${role}`.toUpperCase();
    await HiringJob.updateOne(
      { jobCode },
      {
        $setOnInsert: {
          jobCode,
          aircraftModel: input.modelCode,
          baseAirportIata: input.baseAirportIata.toUpperCase(),
          role,
          headcountNeeded: role === 'CABIN_CREW' ? 6 : 2,
          triggerWorkflowRunId: input.runId,
          status: 'OPEN',
          reason,
        },
      },
      { upsert: true }
    );
  }

  await pushMdUpdate({
    source: 'Crew Agent',
    severity: 'BLOCKED',
    title: `Crew Gap: ${input.modelCode} at ${input.baseAirportIata}`,
    message: reason,
    workflowRunId: input.runId,
    dataLabel: 'SIMULATED',
  });

  return { blocked: true, missingRoles, reason };
}

export function deriveReturnFlightNumber(flightNumber: string): string {
  const m = flightNumber.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!m) return `${flightNumber.trim().toUpperCase()}R`;
  return `${m[1]}${Number(m[2]) + 1}`;
}

export function computeRotationParams(durationHrs: number): {
  turnaroundHrs: number;
  rotationDays: number;
} {
  // Realistic ground turnaround: 1.5h short-haul (<=4h), 2.0h medium/long-haul (>4h)
  const turnaroundHrs = durationHrs > 4 ? 2.0 : 1.5;
  const fullCycleHrs = durationHrs * 2 + turnaroundHrs * 2;
  const rotationDays = Math.max(1, Math.ceil(fullCycleHrs / 24));
  return { turnaroundHrs, rotationDays };
}

async function create14DaySchedule(input: {
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  aircraftRegistration: string;
  aircraftModel: string;
  seatsTotal: number;
  baseFareINR: number;
  durationHrs: number;
  waitingForCrew: boolean;
  workflowRunId: string;
  simDate: Date;
  startOffsetDays: number;
}): Promise<{ outboundCount: number; returnCount: number; totalCount: number; returnFlightNumber: string; turnaroundHrs: number; rotationDays: number }> {
  const baseDay = new Date(Date.UTC(input.simDate.getUTCFullYear(), input.simDate.getUTCMonth(), input.simDate.getUTCDate()));
  const returnFlightNumber = deriveReturnFlightNumber(input.flightNumber);
  const { turnaroundHrs, rotationDays } = computeRotationParams(input.durationHrs);
  let outboundCount = 0;
  let returnCount = 0;

  for (let d = 0; d < 14; d++) {
    const dep = new Date(baseDay.getTime() + (input.startOffsetDays + d * rotationDays) * 86_400_000 + 6 * 3_600_000);
    const arr = new Date(dep.getTime() + input.durationHrs * 3_600_000);

    await FlightSchedule.updateOne(
      { flightNumber: input.flightNumber, departureUtc: dep },
      {
        $setOnInsert: {
          flightNumber: input.flightNumber,
          originIata: input.originIata,
          destinationIata: input.destinationIata,
          departureUtc: dep,
          arrivalUtc: arr,
          aircraftRegistration: input.aircraftRegistration.toUpperCase(),
          aircraftModel: input.aircraftModel,
          seatsTotal: input.seatsTotal,
          seatsAvailable: input.seatsTotal,
          baseFareINR: input.baseFareINR,
          gstRatePct: 5,
          status: 'SCHEDULED',
          waitingForCrew: input.waitingForCrew,
          slotChecked: true,
          workflowRunId: input.workflowRunId,
          fareBuckets: [],
          dataLabel: 'MANUAL',
        },
      },
      { upsert: true }
    );
    outboundCount += 1;

    // Paired return leg on the exact same aircraft after realistic turnaround time
    const retDep = new Date(arr.getTime() + turnaroundHrs * 3_600_000);
    const retArr = new Date(retDep.getTime() + input.durationHrs * 3_600_000);
    await FlightSchedule.updateOne(
      { flightNumber: returnFlightNumber, departureUtc: retDep },
      {
        $setOnInsert: {
          flightNumber: returnFlightNumber,
          originIata: input.destinationIata,
          destinationIata: input.originIata,
          departureUtc: retDep,
          arrivalUtc: retArr,
          aircraftRegistration: input.aircraftRegistration.toUpperCase(),
          aircraftModel: input.aircraftModel,
          seatsTotal: input.seatsTotal,
          seatsAvailable: input.seatsTotal,
          baseFareINR: input.baseFareINR,
          gstRatePct: 5,
          status: 'SCHEDULED',
          waitingForCrew: input.waitingForCrew,
          slotChecked: true,
          workflowRunId: input.workflowRunId,
          fareBuckets: [],
          dataLabel: 'MANUAL',
        },
      },
      { upsert: true }
    );
    returnCount += 1;
  }

  return {
    outboundCount,
    returnCount,
    totalCount: outboundCount + returnCount,
    returnFlightNumber,
    turnaroundHrs,
    rotationDays,
  };
}

async function pickUnservedRoute(payload: Record<string, unknown>, modelCode: string) {
  const explicitOrigin = typeof payload.originIata === 'string' ? payload.originIata.toUpperCase() : undefined;
  const explicitDest = typeof payload.destinationIata === 'string' ? payload.destinationIata.toUpperCase() : undefined;
  const explicitFlight = typeof payload.flightNumber === 'string' ? payload.flightNumber.toUpperCase() : undefined;
  const durationHrs = typeof payload.durationHrs === 'number' ? payload.durationHrs : 5.5;
  const baseFareINR = typeof payload.baseFareINR === 'number' ? payload.baseFareINR : 18500;

  if (explicitOrigin && explicitDest) {
    return {
      originIata: explicitOrigin,
      destinationIata: explicitDest,
      flightNumber: explicitFlight || `BH${Math.abs(hashString(`${explicitOrigin}-${explicitDest}-${modelCode}`)) % 800 + 200}`,
      durationHrs,
      baseFareINR,
    };
  }

  const rights = await TrafficRight.find({ status: 'APPROVED' }).lean();
  for (const tr of rights) {
    const existing = await FlightSchedule.exists({ originIata: tr.originIata, destinationIata: tr.destinationIata });
    if (!existing) {
      return {
        originIata: tr.originIata,
        destinationIata: tr.destinationIata,
        flightNumber: `BH${Math.abs(hashString(tr.routeCode)) % 800 + 200}`,
        durationHrs: tr.isInternational ? 6.0 : 2.2,
        baseFareINR: tr.isInternational ? 19500 : 6500,
      };
    }
  }

  for (const fb of FALLBACK_ROUTES) {
    const existing = await FlightSchedule.exists({ originIata: fb.originIata, destinationIata: fb.destinationIata });
    if (!existing) return fb;
  }

  return FALLBACK_ROUTES[0];
}

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return h;
}

async function handleAircraftInduction(
  ownership: 'LEASED' | 'PURCHASED',
  run: IWorkflowRun,
  item: IDecisionInboxItem,
  actor: WorkflowActor,
  simDate: Date
): Promise<void> {
  const p = item.actionPayload as Record<string, unknown>;
  const modelCode = String(p.modelCode || 'A350-900');
  const registration = String(p.registration || `VT-BH${Math.abs(hashString(run.runId)) % 89 + 10}`).toUpperCase();
  const baseAirportIata = String(p.baseAirportIata || 'DEL').toUpperCase();
  const seatsTotal = typeof p.seatsTotal === 'number' ? p.seatsTotal : DEFAULT_SEATS_BY_MODEL[modelCode] ?? 240;
  const maintenanceReserveINR = typeof p.maintenanceReserveINR === 'number' ? p.maintenanceReserveINR : 25_000_000;
  const monthlyLeaseINR =
    ownership === 'LEASED' ? (typeof p.monthlyLeaseINR === 'number' ? p.monthlyLeaseINR : 28_000_000) : 0;
  const depositINR =
    ownership === 'LEASED'
      ? typeof p.depositINR === 'number'
        ? p.depositINR
        : Math.max(maintenanceReserveINR, monthlyLeaseINR)
      : 0;
  const purchasePriceINR =
    ownership === 'PURCHASED' ? (typeof p.purchasePriceINR === 'number' ? p.purchasePriceINR : 950_000_000) : 0;
  const loanFunded = Boolean(p.loanFunded);

  // Step 1: Finance (double-entry journal entry)
  const financeStep = getOrCreateStep(run, 'finance', 'Finance Agent');
  if (financeStep.status !== 'DONE') {
    financeStep.startedAt = new Date();
    const existingJe = await JournalEntry.findOne({ referenceType: 'WORKFLOW_AIRCRAFT', referenceId: run.runId }).lean();
    const amountINR = ownership === 'LEASED' ? depositINR : purchasePriceINR;
    const creditAccount = ownership === 'PURCHASED' && loanFunded ? '2500' : '1010';
    let entryNumber = existingJe?.entryNumber;

    if (!existingJe) {
      const je = await postJournalEntry({
        simDate,
        description:
          ownership === 'LEASED'
            ? `Aircraft lease deposit & maintenance reserve for ${modelCode} (${registration})`
            : `Aircraft purchase induction for ${modelCode} (${registration})${loanFunded ? ' (loan-funded)' : ''}`,
        sourceModule: 'FLEET',
        referenceType: 'WORKFLOW_AIRCRAFT',
        referenceId: run.runId,
        lines: [
          { accountCode: '1300', debitINR: amountINR, creditINR: 0, memo: `${registration} induction asset/reserve` },
          { accountCode: creditAccount, debitINR: 0, creditINR: amountINR, memo: creditAccount === '2500' ? 'Aviation loan' : 'Cash disbursement' },
        ],
        postedByUserId: actor.userId,
        postedByRole: actor.role,
        postedByName: actor.fullName,
        dataLabel: 'MANUAL',
      });
      entryNumber = je.entryNumber;
    }

    markStepDone(
      financeStep,
      ownership === 'LEASED'
        ? `Posted lease deposit JE #${entryNumber} (INR ${amountINR.toLocaleString('en-IN')}); monthly lease INR ${monthlyLeaseINR.toLocaleString('en-IN')}.`
        : `Posted purchase JE #${entryNumber} (INR ${amountINR.toLocaleString('en-IN')}) via account ${creditAccount}.`,
      { entryNumber, amountINR, monthlyLeaseINR, purchasePriceINR, loanFunded }
    );
    await run.save();
  }

  // Step 2: Fleet induction
  const fleetStep = getOrCreateStep(run, 'fleet', 'Fleet Agent');
  if (fleetStep.status !== 'DONE') {
    fleetStep.startedAt = new Date();
    const tail = await AircraftTail.findOneAndUpdate(
      { registration },
      {
        $setOnInsert: {
          registration,
          modelCode,
          ownership,
          operationalStatus: 'IN_PREPARATION',
          baseAirportIata,
          monthlyLeaseINR,
          purchasePriceINR,
          totalFlightHours: 0,
          totalCycles: 0,
          ageYears: 0.1,
          nextInspectionDueAt: new Date(simDate.getTime() + 180 * 86_400_000),
          maintenanceReserveINR,
          engineHealthEstimate: {
            oilConsumptionStatus: 'NORMAL',
            vibrationTrend: 'STABLE',
            estimatedNextShopVisitHours: 20000,
            dataLabel: 'ESTIMATED',
          },
          defects: [],
          releaseRecords: [
            {
              releaseId: `REL-${registration}-01`,
              engineerName: 'Chief Engineer (Induction)',
              licenceNumber: 'DGCA-AME-DELIVERY',
              inspectionType: 'DAILY',
              validUntil: new Date(simDate.getTime() + 7 * 86_400_000),
              signedAt: simDate,
            },
          ],
          lifeLimitedParts: [],
          dataLabel: 'MANUAL',
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const hasNoGo = tail.defects.some((d) => !d.resolved && d.severity === 'NO_GO');
    if (!hasNoGo && tail.operationalStatus === 'IN_PREPARATION') {
      tail.operationalStatus = 'READY';
      await tail.save();
    }

    markStepDone(
      fleetStep,
      `Inducted ${modelCode} (${registration}) as ${ownership}, status ${tail.operationalStatus} at ${baseAirportIata}.`,
      { registration, modelCode, ownership, operationalStatus: tail.operationalStatus, baseAirportIata }
    );
    await run.save();
  }

  // Step 3: Network route selection
  const networkStep = getOrCreateStep(run, 'network', 'Network Agent');
  let selectedRoute = networkStep.data as
    | { originIata: string; destinationIata: string; flightNumber: string; durationHrs: number; baseFareINR: number }
    | undefined;
  if (networkStep.status !== 'DONE') {
    networkStep.startedAt = new Date();
    selectedRoute = await pickUnservedRoute(p, modelCode);
    markStepDone(
      networkStep,
      `Selected unserved route ${selectedRoute.flightNumber} (${selectedRoute.originIata} → ${selectedRoute.destinationIata}).`,
      selectedRoute as unknown as Record<string, unknown>
    );
    await run.save();
  }
  const route = selectedRoute!;

  // Step 4: Crew verification
  const crewStep = getOrCreateStep(run, 'crew', 'Crew Agent');
  let crewBlocked = crewStep.status === 'BLOCKED';
  if (crewStep.status !== 'DONE' && crewStep.status !== 'BLOCKED') {
    crewStep.startedAt = new Date();
    const crewCheck = await checkCrewAndPlan({
      runId: run.runId,
      modelCode,
      baseAirportIata,
      simDate,
    });
    crewBlocked = crewCheck.blocked;
    if (crewCheck.blocked) {
      markStepBlocked(crewStep, crewCheck.reason, { missingRoles: crewCheck.missingRoles, baseAirportIata, modelCode });
    } else {
      markStepDone(crewStep, crewCheck.reason, { baseAirportIata, modelCode });
    }
    await run.save();
  }

  // Step 5: 14-day paired outbound + return flight schedule
  const scheduleStep = getOrCreateStep(run, 'schedule', 'Schedule Agent');
  if (scheduleStep.status !== 'DONE') {
    scheduleStep.startedAt = new Date();
    const sched = await create14DaySchedule({
      flightNumber: route.flightNumber,
      originIata: route.originIata,
      destinationIata: route.destinationIata,
      aircraftRegistration: registration,
      aircraftModel: modelCode,
      seatsTotal,
      baseFareINR: route.baseFareINR,
      durationHrs: route.durationHrs,
      waitingForCrew: crewBlocked,
      workflowRunId: run.runId,
      simDate,
      startOffsetDays: crewBlocked ? 21 : 3,
    });
    markStepDone(
      scheduleStep,
      `Created ${sched.outboundCount} outbound (${route.flightNumber} ${route.originIata}→${route.destinationIata}) + ${sched.returnCount} return (${sched.returnFlightNumber} ${route.destinationIata}→${route.originIata}) = ${sched.totalCount} flights on ${registration} (${sched.turnaroundHrs}h turnaround, every ${sched.rotationDays}d)${crewBlocked ? ' (waiting for crew)' : ''}.`,
      {
        flightNumber: route.flightNumber,
        returnFlightNumber: sched.returnFlightNumber,
        outboundCount: sched.outboundCount,
        returnCount: sched.returnCount,
        count: sched.totalCount,
        turnaroundHrs: sched.turnaroundHrs,
        rotationDays: sched.rotationDays,
        aircraftRegistration: registration,
        waitingForCrew: crewBlocked,
      }
    );
    await run.save();
  }

  // Step 6: Pricing / fare buckets
  const pricingStep = getOrCreateStep(run, 'pricing', 'Pricing Agent');
  if (pricingStep.status !== 'DONE') {
    pricingStep.startedAt = new Date();
    const buckets = buildFareBuckets(route.baseFareINR, seatsTotal);
    const updated = await FlightSchedule.updateMany(
      { workflowRunId: run.runId },
      { $set: { fareBuckets: buckets } }
    );
    markStepDone(
      pricingStep,
      `Set ${buckets.length} fare buckets across ${updated.modifiedCount || updated.matchedCount} scheduled flights.`,
      { fareBuckets: buckets, updatedCount: updated.matchedCount }
    );
    await run.save();
  }

  // Step 7: Announce
  const announceStep = getOrCreateStep(run, 'announce', 'Comms Agent');
  if (announceStep.status !== 'DONE') {
    announceStep.startedAt = new Date();
    const msg = `${ownership === 'LEASED' ? 'Leased' : 'Purchased'} ${modelCode} (${registration}) inducted; 14-day schedule ${route.flightNumber} (${route.originIata} → ${route.destinationIata}) created${crewBlocked ? ' — BLOCKED on crew training/hiring' : ''}.`;
    await pushMdUpdate({
      source: 'Workflow Engine',
      severity: crewBlocked ? 'BLOCKED' : 'INFO',
      title: `Workflow ${run.runId}: ${modelCode} ${ownership}`,
      message: msg,
      workflowRunId: run.runId,
      dataLabel: 'MANUAL',
    });
    await recordAuditEvent({
      actorUserId: actor.userId,
      actorRole: actor.role,
      actorName: actor.fullName,
      module: 'WORKFLOW_ENGINE',
      action: `${run.type}_CASCADE`,
      entityType: 'WorkflowRun',
      entityId: run.runId,
      reason: msg,
      outcome: crewBlocked ? 'BLOCKED' : 'SUCCESS',
      dataLabel: 'MANUAL',
      simDate,
    });
    markStepDone(announceStep, msg);
    await run.save();
  }
}

async function handlePublishRoute(
  run: IWorkflowRun,
  item: IDecisionInboxItem,
  actor: WorkflowActor,
  simDate: Date
): Promise<void> {
  const p = item.actionPayload as Record<string, unknown>;
  const flightNumber = String(p.flightNumber || 'BH500').toUpperCase();
  const originIata = String(p.originIata || 'DEL').toUpperCase();
  const destinationIata = String(p.destinationIata || 'DXB').toUpperCase();
  const requestedModel = typeof p.aircraftModel === 'string' ? p.aircraftModel : undefined;
  const seatsTotal = typeof p.seatsTotal === 'number' ? p.seatsTotal : DEFAULT_SEATS_BY_MODEL[requestedModel ?? ''] ?? 180;
  const baseFareINR = typeof p.baseFareINR === 'number' ? p.baseFareINR : 14500;
  const durationHrs = typeof p.durationHrs === 'number' ? p.durationHrs : 4.5;
  const routeCode = `${originIata}-${destinationIata}`;

  // Step 1: Fleet readiness check
  const fleetStep = getOrCreateStep(run, 'fleet_check', 'Fleet Agent');
  let assignedTail: { registration: string; modelCode: string; baseAirportIata: string } | undefined =
    fleetStep.status === 'DONE' && fleetStep.data?.registration
      ? {
          registration: String(fleetStep.data.registration),
          modelCode: String(fleetStep.data.modelCode),
          baseAirportIata: String(fleetStep.data.baseAirportIata || originIata),
        }
      : undefined;

  if (fleetStep.status !== 'DONE' && fleetStep.status !== 'BLOCKED') {
    fleetStep.startedAt = new Date();
    const candidateQuery: Record<string, unknown> = { operationalStatus: 'READY' };
    if (requestedModel) candidateQuery.modelCode = requestedModel;

    const candidates = await AircraftTail.find(candidateQuery).lean();
    const freeTail = candidates.find((t) => !t.defects.some((d) => !d.resolved && d.severity === 'NO_GO'));

    if (!freeTail) {
      run.routeIdeaCode = routeCode;
      const msg = `No READY aircraft available${requestedModel ? ` for ${requestedModel}` : ''}; route ${routeCode} stays as IDEA until an aircraft is leased, purchased, or cleared from maintenance.`;
      markStepBlocked(fleetStep, msg, { routeCode, requestedModel });
      await pushMdUpdate({
        source: 'Fleet Agent',
        severity: 'BLOCKED',
        title: `Route ${routeCode} kept as IDEA`,
        message: msg,
        workflowRunId: run.runId,
        dataLabel: 'MANUAL',
      });

      const crewStep = getOrCreateStep(run, 'crew_check', 'Crew Agent');
      markStepBlocked(crewStep, `Skipped because route ${routeCode} has no assigned READY aircraft.`);
      const scheduleStep = getOrCreateStep(run, 'schedule', 'Schedule Agent');
      markStepBlocked(scheduleStep, `No flights created — route ${routeCode} stays as IDEA.`);
      const pricingStep = getOrCreateStep(run, 'pricing', 'Pricing Agent');
      markStepBlocked(pricingStep, `No fare buckets created — route ${routeCode} stays as IDEA.`);
      const announceStep = getOrCreateStep(run, 'announce', 'Comms Agent');
      markStepDone(announceStep, `MD notified: ${routeCode} remains IDEA pending a READY aircraft.`);
      await recordAuditEvent({
        actorUserId: actor.userId,
        actorRole: actor.role,
        actorName: actor.fullName,
        module: 'WORKFLOW_ENGINE',
        action: 'PUBLISH_ROUTE_BLOCKED',
        entityType: 'WorkflowRun',
        entityId: run.runId,
        reason: msg,
        outcome: 'BLOCKED',
        dataLabel: 'MANUAL',
        simDate,
      });
      await run.save();
      return;
    }

    assignedTail = {
      registration: freeTail.registration,
      modelCode: freeTail.modelCode,
      baseAirportIata: freeTail.baseAirportIata || originIata,
    };
    markStepDone(
      fleetStep,
      `Assigned READY aircraft ${freeTail.registration} (${freeTail.modelCode}) to ${routeCode}.`,
      assignedTail
    );
    await run.save();
  }

  if (!assignedTail) {
    return;
  }

  // Step 2: Crew check
  const crewStep = getOrCreateStep(run, 'crew_check', 'Crew Agent');
  let crewBlocked = crewStep.status === 'BLOCKED';
  if (crewStep.status !== 'DONE' && crewStep.status !== 'BLOCKED') {
    crewStep.startedAt = new Date();
    const crewCheck = await checkCrewAndPlan({
      runId: run.runId,
      modelCode: assignedTail.modelCode,
      baseAirportIata: assignedTail.baseAirportIata,
      simDate,
    });
    crewBlocked = crewCheck.blocked;
    if (crewCheck.blocked) {
      markStepBlocked(crewStep, crewCheck.reason, { missingRoles: crewCheck.missingRoles });
    } else {
      markStepDone(crewStep, crewCheck.reason);
    }
    await run.save();
  }

  // Step 3: Schedule 14 paired outbound + return rotations
  const scheduleStep = getOrCreateStep(run, 'schedule', 'Schedule Agent');
  if (scheduleStep.status !== 'DONE') {
    scheduleStep.startedAt = new Date();
    const sched = await create14DaySchedule({
      flightNumber,
      originIata,
      destinationIata,
      aircraftRegistration: assignedTail.registration,
      aircraftModel: assignedTail.modelCode,
      seatsTotal,
      baseFareINR,
      durationHrs,
      waitingForCrew: crewBlocked,
      workflowRunId: run.runId,
      simDate,
      startOffsetDays: crewBlocked ? 21 : 3,
    });
    markStepDone(
      scheduleStep,
      `Created ${sched.outboundCount} outbound (${flightNumber} ${originIata}→${destinationIata}) + ${sched.returnCount} return (${sched.returnFlightNumber} ${destinationIata}→${originIata}) = ${sched.totalCount} flights on ${assignedTail.registration} (${sched.turnaroundHrs}h turnaround, every ${sched.rotationDays}d)${crewBlocked ? ' (waiting for crew)' : ''}.`,
      {
        flightNumber,
        returnFlightNumber: sched.returnFlightNumber,
        outboundCount: sched.outboundCount,
        returnCount: sched.returnCount,
        count: sched.totalCount,
        turnaroundHrs: sched.turnaroundHrs,
        rotationDays: sched.rotationDays,
        aircraftRegistration: assignedTail.registration,
        waitingForCrew: crewBlocked,
      }
    );
    await run.save();
  }

  // Step 4: Pricing
  const pricingStep = getOrCreateStep(run, 'pricing', 'Pricing Agent');
  if (pricingStep.status !== 'DONE') {
    pricingStep.startedAt = new Date();
    const buckets = buildFareBuckets(baseFareINR, seatsTotal);
    const updated = await FlightSchedule.updateMany(
      { workflowRunId: run.runId },
      { $set: { fareBuckets: buckets } }
    );
    markStepDone(
      pricingStep,
      `Set ${buckets.length} fare buckets across ${updated.modifiedCount || updated.matchedCount} flights.`,
      { fareBuckets: buckets, updatedCount: updated.matchedCount }
    );
    await run.save();
  }

  // Step 5: Announce
  const announceStep = getOrCreateStep(run, 'announce', 'Comms Agent');
  if (announceStep.status !== 'DONE') {
    announceStep.startedAt = new Date();
    const msg = `Published route ${flightNumber} (${originIata} → ${destinationIata}) using ${assignedTail.registration}${crewBlocked ? ' — BLOCKED on crew training/hiring' : ''}.`;
    await pushMdUpdate({
      source: 'Workflow Engine',
      severity: crewBlocked ? 'BLOCKED' : 'INFO',
      title: `Workflow ${run.runId}: Published ${routeCode}`,
      message: msg,
      workflowRunId: run.runId,
      dataLabel: 'MANUAL',
    });
    await recordAuditEvent({
      actorUserId: actor.userId,
      actorRole: actor.role,
      actorName: actor.fullName,
      module: 'WORKFLOW_ENGINE',
      action: 'PUBLISH_ROUTE_CASCADE',
      entityType: 'WorkflowRun',
      entityId: run.runId,
      reason: msg,
      outcome: crewBlocked ? 'BLOCKED' : 'SUCCESS',
      dataLabel: 'MANUAL',
      simDate,
    });
    markStepDone(announceStep, msg);
    await run.save();
  }
}

const WORKFLOW_HANDLERS: Record<WorkflowActionType, WorkflowHandler> = {
  LEASE_AIRCRAFT: (run, item, actor, simDate) => handleAircraftInduction('LEASED', run, item, actor, simDate),
  PURCHASE_AIRCRAFT: (run, item, actor, simDate) => handleAircraftInduction('PURCHASED', run, item, actor, simDate),
  PUBLISH_ROUTE: (run, item, actor, simDate) => handlePublishRoute(run, item, actor, simDate),
};

export async function executeWorkflowForDecision(
  item: IDecisionInboxItem,
  actor: WorkflowActor
): Promise<WorkflowExecutionResult> {
  if (item.actionType !== 'LEASE_AIRCRAFT' && item.actionType !== 'PURCHASE_AIRCRAFT' && item.actionType !== 'PUBLISH_ROUTE') {
    const runId = `WF-${item.inboxCode}`.toUpperCase();
    const run = await WorkflowRun.findOneAndUpdate(
      { runId },
      {
        $setOnInsert: {
          runId,
          type: 'PUBLISH_ROUTE',
          trigger: item.inboxCode,
          overallStatus: 'COMPLETED',
          steps: [
            {
              name: 'acknowledge',
              agent: item.raisedByAgent,
              status: 'DONE',
              message: `Decision approved (${item.actionType}). No automated cascade configured for this action type.`,
              startedAt: new Date(),
              finishedAt: new Date(),
            },
          ],
          startedByName: actor.fullName,
          startedByRole: actor.role,
          startedAt: new Date(),
          finishedAt: new Date(),
          dataLabel: 'MANUAL',
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    return { workflowRun: run, executionResult: `Approved ${item.actionType} (${item.inboxCode}).` };
  }

  const runId = `WF-${item.inboxCode}`.toUpperCase();
  const simDate = await getSimDate();

  let run = await WorkflowRun.findOne({ runId });
  if (!run) {
    run = await WorkflowRun.create({
      runId,
      type: item.actionType,
      trigger: item.inboxCode,
      overallStatus: 'RUNNING',
      steps: [],
      startedByName: actor.fullName,
      startedByRole: actor.role,
      startedAt: new Date(),
      dataLabel: 'MANUAL',
    });
  }

  const handler = WORKFLOW_HANDLERS[item.actionType];
  try {
    await handler(run, item, actor, simDate);
    const hasBlocked = run.steps.some((s) => s.status === 'BLOCKED');
    const hasFailed = run.steps.some((s) => s.status === 'FAILED');
    run.overallStatus = hasFailed ? 'FAILED' : hasBlocked ? 'COMPLETED_WITH_BLOCKERS' : 'COMPLETED';
    run.finishedAt = new Date();
    await run.save();
  } catch (err) {
    run.overallStatus = 'FAILED';
    run.finishedAt = new Date();
    const errStep = getOrCreateStep(run, 'error', 'Workflow Engine');
    errStep.status = 'FAILED';
    errStep.message = err instanceof Error ? err.message : String(err);
    errStep.finishedAt = new Date();
    await run.save();
    throw err;
  }

  const blockedSteps = run.steps.filter((s) => s.status === 'BLOCKED');
  const executionResult =
    blockedSteps.length > 0
      ? `Workflow ${run.runId} finished with blockers: ${blockedSteps.map((s) => `${s.name} (${s.message})`).join('; ')}`
      : `Workflow ${run.runId} completed (${run.steps.length} steps DONE).`;

  return { workflowRun: run, executionResult };
}
