import { AutopilotState, DecisionInboxItem } from '../models/DecisionInbox';
import { SimulationClock } from '../models/SimulationClock';
import { CrewMember, HiringJob, TrainingPlan } from '../models/CrewDuty';
import { Loan } from '../models/Loan';
import { BookingOrder, FlightSchedule, ServiceRecoveryCase } from '../models/Commercial';
import { AircraftTail } from '../models/Airworthiness';
import { WorkflowRun } from '../models/WorkflowRun';
import { AgentActivityLog, AgentControl } from '../models/AgentActivityLog';
import { computeTrialBalance, postJournalEntry } from './doubleEntryEngine';
import { scoreLoanApplication } from './bankAgent';
import { routeActionByPolicy } from './autonomousSimEngine';
import { pushMdUpdate } from './workflowEngine';
import { recordAuditEvent } from './auditEngine';
import { runTick } from './tick';

export interface StartAirlineStep {
  agent: string;
  department: string;
  status: 'DONE' | 'NEEDS_MD_APPROVAL' | 'INFO';
  title: string;
  detail: string;
}

export interface StartAirlineResult {
  startedAt: string;
  simTime: string;
  steps: StartAirlineStep[];
  tickSummary: {
    tickId: string;
    agentsRun: string[];
    elapsedSimHours: number;
  };
}

/**
 * Day-1 Autonomous Airline Launch Orchestrator.
 * Idempotent: safe to click again without duplicating equity, loans, hiring jobs, or proposals.
 */
export async function startAirlineDayOne(actor: {
  userId?: string;
  role: string;
  fullName: string;
}): Promise<StartAirlineResult> {
  const steps: StartAirlineStep[] = [];
  const now = new Date();

  // 1. Check Clock, Trial Balance, Existing Loan & Inbox in ONE parallel batch
  const [clock, tb, existingLoan, existingInboxDocs] = await Promise.all([
    SimulationClock.findOneAndUpdate(
      { singletonKey: 'GLOBAL_CLOCK' },
      {
        $setOnInsert: {
          singletonKey: 'GLOBAL_CLOCK',
          simTime: new Date('2027-01-01T00:00:00.000Z'),
          notes: 'Initial Day-1 airline launch epoch.',
        },
        $set: {
          mode: 'FAST_FORWARD',
          speedMultiplier: 60,
          lastUpdatedWallTime: now,
        },
      },
      { upsert: true, returnDocument: 'after' }
    ),
    computeTrialBalance(),
    Loan.findOne({ loanCode: 'LN-DAY1-01' }).lean(),
    DecisionInboxItem.find({
      inboxCode: { $in: ['INB-DAY1-A350', 'INB-DAY1-B787', 'INB-DAY1-RT-DXB', 'INB-DAY1-RT-SIN'] },
    })
      .select('inboxCode')
      .lean(),
  ]);
  const simDate = new Date(clock.simTime);
  const existingInboxCodes = new Set(existingInboxDocs.map((d) => d.inboxCode));

  // CFO Agent — Ensure founder equity baseline & check treasury
  if (tb.highlights.cashReceivedBalanceINR <= 0 && tb.entryCount === 0) {
    await postJournalEntry({
      simDate,
      description: 'Day-1 founder equity capital injection',
      sourceModule: 'EQUITY',
      referenceType: 'DAY1_LAUNCH',
      referenceId: 'FOUNDER-EQ-01',
      lines: [
        { accountCode: '1010', debitINR: 100_000_000, creditINR: 0, memo: 'Initial operating cash' },
        { accountCode: '3010', debitINR: 0, creditINR: 100_000_000, memo: 'Share capital / founder equity' },
      ],
      postedByUserId: actor.userId,
      postedByRole: actor.role,
      postedByName: actor.fullName,
      dataLabel: 'MANUAL',
    });
    steps.push({
      agent: 'CFO & Treasury Agent',
      department: 'FINANCE',
      status: 'DONE',
      title: 'Founder Equity Capital Posted',
      detail: 'Posted balanced Day-1 entry: ₹10,00,00,000 Cash (1010) / Share Capital (3010).',
    });
  } else {
    steps.push({
      agent: 'CFO & Treasury Agent',
      department: 'FINANCE',
      status: 'DONE',
      title: 'Treasury Baseline Verified',
      detail: `Existing cash ₹${tb.highlights.cashReceivedBalanceINR.toLocaleString('en-IN')} | Trial balance balanced: ${tb.balanced ? 'YES' : 'NO'}.`,
    });
  }

  // 2. Finance & Bank Agent — File initial Day-1 working capital loan application
  if (!existingLoan) {
    const decision = await scoreLoanApplication({
      amountINR: 15_000_000,
      tenureMonths: 36,
      collateralValueINR: 22_000_000,
    });
    await Loan.create({
      loanCode: 'LN-DAY1-01',
      bankName: 'State Aviation Finance Bank',
      purpose: 'Day-1 fleet induction deposits & station setup',
      amountINR: 15_000_000,
      tenureMonths: 36,
      annualRatePct: decision.annualRatePct,
      collateralDescription: 'Launch capital & aircraft lease reserve',
      collateralValueINR: 22_000_000,
      status: decision.decision,
      scoring: {
        dscr: decision.dscr,
        cashRunwayMonths: decision.cashRunwayMonths,
        debtToEquity: decision.debtToEquity,
        collateralCoverage: decision.collateralCoverage,
        missedEmiCount: decision.missedEmiCount,
        score: decision.score,
        reasons: decision.reasons,
        hardQuestions: decision.hardQuestions,
      },
      appliedByName: actor.fullName,
      dataLabel: 'MANUAL',
    });
    steps.push({
      agent: 'Bank & Underwriting Agent',
      department: 'FINANCE',
      status: 'NEEDS_MD_APPROVAL',
      title: 'Day-1 Loan Offer Ready (LN-DAY1-01)',
      detail: `Bank scored ₹1.5 Cr working-capital loan ${decision.score}/100 → ${decision.decision} (${decision.annualRatePct}% p.a.). Accept in Loans & EMIs tab.`,
    });
  } else {
    steps.push({
      agent: 'Bank & Underwriting Agent',
      department: 'FINANCE',
      status: 'INFO',
      title: 'Day-1 Loan Already Filed (LN-DAY1-01)',
      detail: `Current status: ${existingLoan.status}.`,
    });
  }

  // 3. Fleet Acquisition Agent — Queue A350-900 lease & B787-9 purchase proposals (MD approves!)
  const fleetProposals = [
    {
      category: 'LEASE_AIRCRAFT' as const,
      inboxCode: 'INB-DAY1-A350',
      title: 'Day-1 Flagship Lease: Airbus A350-900 (VT-BHB)',
      actionType: 'LEASE_AIRCRAFT' as const,
      summary: 'Widebody flagship for international hub routes (DEL-SIN / DEL-LHR).',
      recommendation: 'Approve dry-lease induction to trigger Finance, Fleet, Crew, Schedule & Pricing cascade.',
      actionPayload: {
        registration: 'VT-BHB',
        modelCode: 'A350-900',
        baseAirportIata: 'DEL',
        monthlyLeaseINR: 28_000_000,
        maintenanceReserveINR: 30_000_000,
        originIata: 'DEL',
        destinationIata: 'SIN',
        flightNumber: 'BH501',
        durationHrs: 5.5,
        baseFareINR: 18500,
      },
    },
    {
      category: 'BUY_AIRCRAFT' as const,
      inboxCode: 'INB-DAY1-B787',
      title: 'Day-1 Fleet Purchase: Boeing 787-9 Dreamliner (VT-BHC)',
      actionType: 'PURCHASE_AIRCRAFT' as const,
      summary: 'Long-haul Dreamliner for Europe/Gulf network expansion.',
      recommendation: 'Approve loan-funded purchase induction for long-term fleet equity.',
      actionPayload: {
        registration: 'VT-BHC',
        modelCode: 'B787-9',
        baseAirportIata: 'BOM',
        purchasePriceINR: 950_000_000,
        loanFunded: true,
        originIata: 'BOM',
        destinationIata: 'LHR',
        flightNumber: 'BH601',
        durationHrs: 9.2,
        baseFareINR: 38000,
      },
    },
  ];

  const fleetResults = await Promise.all(
    fleetProposals.map(async (prop) => {
      if (existingInboxCodes.has(prop.inboxCode)) return false;
      const routed = await routeActionByPolicy({
        ...prop,
        department: 'FLEET',
        raisedByAgent: 'Fleet Acquisition Agent',
        bestCaseINR: 180_000_000,
        expectedCaseINR: 92_000_000,
        worstCaseINR: -35_000_000,
      });
      return routed.queuedInbox;
    })
  );
  const fleetQueued = fleetResults.filter(Boolean).length;
  steps.push({
    agent: 'Fleet Acquisition Agent',
    department: 'FLEET',
    status: fleetQueued > 0 ? 'NEEDS_MD_APPROVAL' : 'INFO',
    title: 'Initial Fleet Proposals Queued',
    detail:
      fleetQueued > 0
        ? `Queued ${fleetQueued} aircraft proposal(s) (A350-900 lease + B787-9 purchase) in your Decision Inbox.`
        : 'Day-1 fleet proposals already exist in Decision Inbox.',
  });

  // 4. Network & Route Planning Agent — Queue initial routes
  const routeProposals = [
    {
      inboxCode: 'INB-DAY1-RT-DXB',
      title: 'Launch Hub Route: DEL → DXB (BH402)',
      originIata: 'DEL',
      destinationIata: 'DXB',
      flightNumber: 'BH402',
      aircraftModel: 'B787-9',
      durationHrs: 3.8,
      baseFareINR: 14500,
    },
    {
      inboxCode: 'INB-DAY1-RT-SIN',
      title: 'Launch Hub Route: BOM → SIN (BH510)',
      originIata: 'BOM',
      destinationIata: 'SIN',
      flightNumber: 'BH510',
      aircraftModel: 'A350-900',
      durationHrs: 5.5,
      baseFareINR: 18500,
    },
  ];
  const routeResults = await Promise.all(
    routeProposals.map(async (r) => {
      if (existingInboxCodes.has(r.inboxCode)) return false;
      const routed = await routeActionByPolicy({
        category: 'NEW_INTL_ROUTE_OR_HUB',
        inboxCode: r.inboxCode,
        title: r.title,
        department: 'ROUTES',
        raisedByAgent: 'Network & Route Planning Agent',
        summary: `Initial international sector connecting ${r.originIata} hub to ${r.destinationIata}.`,
        recommendation: `Approve after inducting a READY ${r.aircraftModel} aircraft.`,
        actionType: 'PUBLISH_ROUTE',
        actionPayload: r,
        bestCaseINR: 42_000_000,
        expectedCaseINR: 26_000_000,
        worstCaseINR: 8_000_000,
      });
      return routed.queuedInbox;
    })
  );
  const routesQueued = routeResults.filter(Boolean).length;
  steps.push({
    agent: 'Network & Route Planning Agent',
    department: 'ROUTES',
    status: routesQueued > 0 ? 'NEEDS_MD_APPROVAL' : 'INFO',
    title: 'Initial International Routes Proposed',
    detail:
      routesQueued > 0
        ? `Queued ${routesQueued} hub route(s) (DEL→DXB, BOM→SIN) for MD approval.`
        : 'Day-1 route proposals already queued.',
  });

  // 5. HR & Crew Hiring Agent — Open pilot & cabin crew hiring jobs automatically (no inbox clutter)
  const hiringDefs = [
    { jobCode: 'HIRE-DAY1-CAP-A350', model: 'A350-900', base: 'DEL', role: 'CAPTAIN' as const, count: 4 },
    { jobCode: 'HIRE-DAY1-FO-A350', model: 'A350-900', base: 'DEL', role: 'FIRST_OFFICER' as const, count: 4 },
    { jobCode: 'HIRE-DAY1-CC-DEL', model: 'A350-900', base: 'DEL', role: 'CABIN_CREW' as const, count: 16 },
    { jobCode: 'HIRE-DAY1-CAP-B787', model: 'B787-9', base: 'BOM', role: 'CAPTAIN' as const, count: 4 },
  ];
  await Promise.all([
    ...hiringDefs.map((h) =>
      HiringJob.updateOne(
        { jobCode: h.jobCode },
        {
          $setOnInsert: {
            jobCode: h.jobCode,
            aircraftModel: h.model,
            baseAirportIata: h.base,
            role: h.role,
            headcountNeeded: h.count,
            status: 'OPEN',
            reason: 'Day-1 airline startup crew recruitment.',
          },
        },
        { upsert: true }
      )
    ),
    TrainingPlan.updateOne(
      { planCode: 'TRN-DAY1-DEL-A350' },
      {
        $setOnInsert: {
          planCode: 'TRN-DAY1-DEL-A350',
          aircraftModel: 'A350-900',
          baseAirportIata: 'DEL',
          rolesNeeded: ['CAPTAIN', 'FIRST_OFFICER', 'CABIN_CREW'],
          estimatedDays: 20,
          earliestReadyDate: new Date(simDate.getTime() + 20 * 86_400_000),
          status: 'PLANNED',
          reason: 'Day-1 type-rating and cabin safety onboarding plan.',
        },
      },
      { upsert: true }
    ),
    AutopilotState.findOneAndUpdate(
      { singletonKey: 'AUTOPILOT' },
      {
        $setOnInsert: { singletonKey: 'AUTOPILOT', cycleCount: 0, totalMlBookings: 0, recentAgentLogs: [] },
        $set: { enabled: true, lastCycleAt: now },
      },
      { upsert: true, returnDocument: 'after' }
    ),
  ]);
  steps.push({
    agent: 'HR & Crew Hiring Agent',
    department: 'CREW',
    status: 'DONE',
    title: 'Crew Recruitment & Training Launched',
    detail: 'Opened 4 Day-1 hiring jobs (Captains, First Officers, Cabin Crew) at DEL & BOM + 20-day onboarding plan.',
  });

  // 6. Run first live catch-up tick + notify MD in parallel
  const tick = await runTick({ advanceSimHours: 1 });
  steps.push({
    agent: '24/7 Autonomous Operations Engine',
    department: 'OPERATIONS',
    status: 'DONE',
    title: 'All AI Agents Activated (24/7 Mode)',
    detail: `Tick ${tick.tickId} ran ${tick.agentsRun.length} agents (${tick.agentsRun.join(', ')}). Clock set to FAST_FORWARD (60x).`,
  });

  await Promise.all([
    pushMdUpdate({
      source: 'Day-1 Launch Orchestrator',
      severity: 'INFO',
      title: 'Airline Day-1 Startup Launched',
      message: `All departments started by ${actor.fullName}. Check Decision Inbox for aircraft & route approvals, and Loans & EMIs to review LN-DAY1-01.`,
      dataLabel: 'MANUAL',
    }),
    recordAuditEvent({
      actorUserId: actor.userId,
      actorRole: actor.role,
      actorName: actor.fullName,
      module: 'AIRLINE_LAUNCH',
      action: 'DAY1_START_AIRLINE',
      entityType: 'AutopilotState',
      entityId: 'AUTOPILOT',
      reason: 'MD clicked Start Airline on Day 1 — launched all specialist AI departments.',
      outcome: 'SUCCESS',
      dataLabel: 'MANUAL',
      simDate,
    }),
  ]);

  return {
    startedAt: now.toISOString(),
    simTime: tick.simTime ?? simDate.toISOString(),
    steps,
    tickSummary: {
      tickId: tick.tickId,
      agentsRun: tick.agentsRun,
      elapsedSimHours: tick.elapsedSimHours,
    },
  };
}

/**
 * Resets operational airline data back to Day 0.
 * Preserves User accounts, ChartAccount, DataSource, FreeTierCost, ApprovalPolicy,
 * and immutable AuditEvent / JournalEntry history.
 */
export async function resetAirlineToDayZero(actor: {
  userId?: string;
  role: string;
  fullName: string;
}): Promise<{ resetAt: string; deleted: Record<string, number>; simTime: string }> {
  const now = new Date();
  const [
    flights,
    bookings,
    cases,
    aircraft,
    inbox,
    workflows,
    loans,
    hiring,
    training,
    crew,
    agentLogs,
    agentControls,
  ] = await Promise.all([
    FlightSchedule.deleteMany({}),
    BookingOrder.deleteMany({}),
    ServiceRecoveryCase.deleteMany({}),
    AircraftTail.deleteMany({}),
    DecisionInboxItem.deleteMany({}),
    WorkflowRun.deleteMany({}),
    Loan.deleteMany({}),
    HiringJob.deleteMany({}),
    TrainingPlan.deleteMany({}),
    CrewMember.deleteMany({}),
    AgentActivityLog.deleteMany({}),
    AgentControl.deleteMany({}),
  ]);

  await AutopilotState.findOneAndUpdate(
    { singletonKey: 'AUTOPILOT' },
    {
      $set: {
        enabled: false,
        cycleCount: 0,
        totalMlBookings: 0,
        lastCycleAt: null,
        recentAgentLogs: [],
        mdUpdates: [
          {
            at: now,
            source: 'MD Reset',
            severity: 'INFO',
            title: 'Airline Reset to Day 0',
            message: `Operational state cleared by ${actor.fullName}. Click "Start Airline" to begin Day 1.`,
            dataLabel: 'MANUAL',
          },
        ],
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  await SimulationClock.findOneAndUpdate(
    { singletonKey: 'GLOBAL_CLOCK' },
    {
      $set: {
        simTime: now,
        mode: 'PAUSED',
        speedMultiplier: 1,
        lastTickAt: now,
        lastUpdatedWallTime: now,
        lockOwner: null,
        lockExpiresAt: null,
        totalTicks: 0,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  await recordAuditEvent({
    actorUserId: actor.userId,
    actorRole: actor.role,
    actorName: actor.fullName,
    module: 'AIRLINE_LAUNCH',
    action: 'AIRLINE_RESET_TO_DAY_ZERO',
    entityType: 'AutopilotState',
    entityId: 'AUTOPILOT',
    reason: 'MD explicitly reset operational airline state to Day 0.',
    outcome: 'SUCCESS',
    dataLabel: 'MANUAL',
    simDate: now,
  });

  return {
    resetAt: now.toISOString(),
    simTime: now.toISOString(),
    deleted: {
      flights: flights.deletedCount ?? 0,
      bookings: bookings.deletedCount ?? 0,
      cases: cases.deletedCount ?? 0,
      aircraft: aircraft.deletedCount ?? 0,
      inbox: inbox.deletedCount ?? 0,
      workflows: workflows.deletedCount ?? 0,
      loans: loans.deletedCount ?? 0,
      hiring: hiring.deletedCount ?? 0,
      training: training.deletedCount ?? 0,
      crew: crew.deletedCount ?? 0,
      agentLogs: agentLogs.deletedCount ?? 0,
      agentControls: agentControls.deletedCount ?? 0,
    },
  };
}
