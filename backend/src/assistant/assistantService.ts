import crypto from 'crypto';
import { DecisionInboxItem } from '../models/DecisionInbox';
import { FlightSchedule } from '../models/Commercial';
import { executeWorkflowForDecision } from '../core/workflowEngine';
import { pushMdUpdate } from '../core/workflowEngine';
import { recordAuditEvent } from '../core/auditEngine';
import {
  getAirbornePassengers,
  getCash,
  getCrewAvailability,
  getFleet,
  getFlightsOnRoute,
  getFreeAircraft,
  getInbox,
  getRoutes,
  getUpdatesSince,
} from './tools';

export interface AssistantPlan {
  planId: string;
  actionType: 'PUBLISH_ROUTE' | 'EMERGENCY_STOP_ROUTINE_FLIGHTS';
  summary: string;
  steps: string[];
  warnings: string[];
  costINR: number;
  impact: Record<string, unknown>;
  requiresConfirmation: true;
  payload: Record<string, unknown>;
  createdAt: string;
}

const pendingPlans = new Map<string, AssistantPlan>();

const CITY_TO_IATA: Record<string, string> = {
  delhi: 'DEL',
  del: 'DEL',
  mumbai: 'BOM',
  bom: 'BOM',
  bengaluru: 'BLR',
  bangalore: 'BLR',
  blr: 'BLR',
  dubai: 'DXB',
  dxb: 'DXB',
  singapore: 'SIN',
  sin: 'SIN',
  london: 'LHR',
  lhr: 'LHR',
  paris: 'CDG',
  cdg: 'CDG',
  frankfurt: 'FRA',
  fra: 'FRA',
  sydney: 'SYD',
  syd: 'SYD',
  doha: 'DOH',
  doh: 'DOH',
};

function parseRouteIntent(text: string): { origin?: string; destination?: string; via?: string } {
  const lower = text.toLowerCase();
  const match = lower.match(/(?:start|open|add|launch|fly)\s+([a-z]+)\s+to\s+([a-z]+)(?:\s+via\s+([a-z]+))?/i);
  if (!match) return {};
  return {
    origin: CITY_TO_IATA[match[1].toLowerCase()],
    destination: CITY_TO_IATA[match[2].toLowerCase()],
    via: match[3] ? CITY_TO_IATA[match[3].toLowerCase()] : undefined,
  };
}

export async function chatWithAssistant(input: {
  message: string;
  actor: { userId?: string; role: string; fullName: string };
}): Promise<{
  reply: string;
  toolsUsed: string[];
  plan?: AssistantPlan;
  data?: Record<string, unknown>;
}> {
  const text = input.message.trim();
  const lower = text.toLowerCase();
  const toolsUsed: string[] = [];

  // 1. Emergency stop intent — NEVER executes until POST /assistant/confirm
  if (lower.includes('stop all') && lower.includes('flight')) {
    const impact = await getAirbornePassengers();
    toolsUsed.push('getAirbornePassengers');
    const planId = `PLAN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const plan: AssistantPlan = {
      planId,
      actionType: 'EMERGENCY_STOP_ROUTINE_FLIGHTS',
      summary: `Cancel ${impact.cancellableFlightsCount} non-departed routine flight(s). ${impact.airborneFlightsCount} airborne flight(s) carrying ${impact.airbornePassengers} passenger(s) will CONTINUE safely to destination.`,
      steps: [
        'Keep all currently airborne aircraft in flight until safe landing.',
        `Cancel ${impact.cancellableFlightsCount} scheduled/check-in/boarding flight(s).`,
        `Queue passenger rebooking/compensation notices (est. INR ${impact.estimatedCompensationINR.toLocaleString('en-IN')}).`,
        'Log emergency stop action to immutable AuditEvent log.',
      ],
      warnings: [
        impact.airborneFlightsCount > 0
          ? `${impact.airborneFlightsCount} aircraft currently in the air (${impact.airborneFlightNumbers.join(', ')}) cannot be stopped mid-air.`
          : 'No aircraft are currently airborne.',
        `Estimated compensation/refund exposure: INR ${impact.estimatedCompensationINR.toLocaleString('en-IN')}.`,
      ],
      costINR: impact.estimatedCompensationINR,
      impact: impact as unknown as Record<string, unknown>,
      requiresConfirmation: true,
      payload: { reason: text },
      createdAt: new Date().toISOString(),
    };
    pendingPlans.set(planId, plan);

    await recordAuditEvent({
      actorUserId: input.actor.userId,
      actorRole: input.actor.role,
      actorName: input.actor.fullName,
      module: 'ASSISTANT',
      action: 'EMERGENCY_PLAN_PROPOSED',
      entityType: 'AssistantPlan',
      entityId: planId,
      reason: plan.summary,
      outcome: 'SUCCESS',
      dataLabel: 'MANUAL',
    });

    return {
      reply: `Sir, before I execute an emergency stop: ${impact.airborneFlightsCount} aircraft are currently airborne with ${impact.airbornePassengers} passenger(s) and WILL continue safely. ${impact.cancellableFlightsCount} non-departed flight(s) would be cancelled (est. compensation INR ${impact.estimatedCompensationINR.toLocaleString('en-IN')}). Nothing has been stopped yet — please confirm plan ${planId} to proceed.`,
      toolsUsed,
      plan,
    };
  }

  // 2. Route start intent — check existing flights, free aircraft, crew, then warn & ask
  const routeIntent = parseRouteIntent(text);
  if (routeIntent.origin && routeIntent.destination) {
    const [existing, free, crew] = await Promise.all([
      getFlightsOnRoute(routeIntent.origin, routeIntent.destination, routeIntent.via),
      getFreeAircraft(),
      getCrewAvailability(routeIntent.origin),
    ]);
    toolsUsed.push('getFlightsOnRoute', 'getFreeAircraft', 'getCrewAvailability');

    const warnings: string[] = [];
    if (existing.existingCount > 0) {
      warnings.push(
        `${existing.existingCount} flight(s) already operate on this corridor (${existing.flightNumbers.join(', ')}).`
      );
    }
    if (free.count === 0) {
      warnings.push('No READY aircraft is currently free; the route would stay as IDEA until an aircraft is available.');
    }
    if (crew.captains === 0 || crew.firstOfficers === 0 || crew.cabinCrew === 0) {
      warnings.push(`Crew gap detected at ${routeIntent.origin} (Captains: ${crew.captains}, FO: ${crew.firstOfficers}, Cabin: ${crew.cabinCrew}).`);
    }

    const planId = `PLAN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const flightNumber = `BH${Math.floor(500 + (routeIntent.origin.charCodeAt(0) + routeIntent.destination.charCodeAt(0)) % 399)}`;
    const plan: AssistantPlan = {
      planId,
      actionType: 'PUBLISH_ROUTE',
      summary: `Create and publish route ${routeIntent.origin} → ${routeIntent.destination}${routeIntent.via ? ` (via ${routeIntent.via})` : ''} as ${flightNumber}.`,
      steps: [
        'Run fleet readiness check and assign a READY aircraft (or hold as IDEA if none free).',
        'Verify rated crew availability and auto-create training/hiring job if missing.',
        'Generate 14 days of FlightSchedule rows and fare buckets.',
        'Post summary to MD updates and audit log.',
      ],
      warnings,
      costINR: 0,
      impact: { existing, freeAircraftCount: free.count, crew },
      requiresConfirmation: true,
      payload: {
        flightNumber,
        originIata: routeIntent.origin,
        destinationIata: routeIntent.destination,
        viaIata: routeIntent.via,
        baseFareINR: 18500,
        durationHrs: 5.5,
      },
      createdAt: new Date().toISOString(),
    };
    pendingPlans.set(planId, plan);

    const lead =
      existing.existingCount > 0
        ? `Sir, ${existing.existingCount} flight(s) already operate on this route (${existing.flightNumbers.join(', ')}). Do you want to add another, replace one, or change the plan?`
        : `Sir, no flights currently operate on ${routeIntent.origin} → ${routeIntent.destination}. I checked fleet (${free.count} READY aircraft) and crew at ${routeIntent.origin}.`;

    await recordAuditEvent({
      actorUserId: input.actor.userId,
      actorRole: input.actor.role,
      actorName: input.actor.fullName,
      module: 'ASSISTANT',
      action: 'ROUTE_PLAN_PROPOSED',
      entityType: 'AssistantPlan',
      entityId: planId,
      reason: lead,
      outcome: 'SUCCESS',
      dataLabel: 'MANUAL',
    });

    return {
      reply: `${lead} Review warnings and confirm plan ${planId} when ready.`,
      toolsUsed,
      plan,
    };
  }

  // 3. "What is waiting for me" / inbox query
  if (lower.includes('waiting') || lower.includes('inbox') || lower.includes('pending') || lower.includes('approve')) {
    const inbox = await getInbox();
    toolsUsed.push('getInbox');
    const summary =
      inbox.pendingCount === 0
        ? 'Your Decision Inbox is clear. There are no pending decisions waiting for you.'
        : `You have ${inbox.pendingCount} pending decision(s): ${inbox.items.map((i) => `${i.inboxCode} (${i.title}, ${i.urgency})`).join('; ')}.`;
    return { reply: summary, toolsUsed, data: { inbox } };
  }

  // 4. Cash / finance / loans query
  if (lower.includes('cash') || lower.includes('money') || lower.includes('emi') || lower.includes('loan')) {
    const cash = await getCash();
    toolsUsed.push('getCash');
    return {
      reply: `Current cash is INR ${cash.cashINR.toLocaleString('en-IN')}, deferred ticket revenue is INR ${cash.deferredRevenueINR.toLocaleString('en-IN')}, outstanding loan debt is INR ${cash.totalOutstandingDebtINR.toLocaleString('en-IN')}. Trial balance balanced: ${cash.balanced ? 'YES' : 'NO'}.`,
      toolsUsed,
      data: { cash },
    };
  }

  // 5. Fleet query
  if (lower.includes('fleet') || lower.includes('aircraft') || lower.includes('plane')) {
    const fleet = await getFleet();
    toolsUsed.push('getFleet');
    return {
      reply: `Fleet total: ${fleet.total} aircraft (${fleet.ready} READY, ${fleet.grounded} GROUNDED, ${fleet.inPreparation} IN_PREPARATION).`,
      toolsUsed,
      data: { fleet },
    };
  }

  // 6. Default read-only advisory overview (NEVER triggers an action!)
  const [fleet, inbox, cash, routes] = await Promise.all([getFleet(), getInbox(), getCash(), getRoutes()]);
  toolsUsed.push('getFleet', 'getInbox', 'getCash', 'getRoutes');
  return {
    reply: `Read-only summary: ${fleet.total} aircraft (${fleet.ready} READY), ${routes.length} active route(s), ${inbox.pendingCount} pending inbox decision(s), and cash INR ${cash.cashINR.toLocaleString('en-IN')}. Ask to check a route, open your inbox, or propose an action plan.`,
    toolsUsed,
    data: { fleet, inbox, cash, routes },
  };
}

export async function confirmAssistantPlan(input: {
  planId: string;
  actor: { userId?: string; role: string; fullName: string };
}): Promise<{ ok: boolean; plan: AssistantPlan; executionResult: string; details?: Record<string, unknown> }> {
  const plan = pendingPlans.get(input.planId.toUpperCase());
  if (!plan) {
    throw new Error(`Plan '${input.planId}' not found or already executed.`);
  }
  pendingPlans.delete(plan.planId);

  if (plan.actionType === 'EMERGENCY_STOP_ROUTINE_FLIGHTS') {
    const impact = await getAirbornePassengers();
    const res = await FlightSchedule.updateMany(
      { status: { $in: ['SCHEDULED', 'CHECK_IN', 'BOARDING'] } },
      { $set: { status: 'CANCELLED', delayReason: 'Emergency stop ordered by MD' } }
    );
    const executionResult = `Emergency stop executed: ${res.modifiedCount} non-departed flight(s) cancelled. ${impact.airborneFlightsCount} airborne flight(s) continue safely.`;
    await pushMdUpdate({
      source: 'Executive Assistant',
      severity: 'BLOCKED',
      title: `Emergency Stop Executed (${plan.planId})`,
      message: executionResult,
      dataLabel: 'MANUAL',
    });
    await recordAuditEvent({
      actorUserId: input.actor.userId,
      actorRole: input.actor.role,
      actorName: input.actor.fullName,
      module: 'ASSISTANT',
      action: 'EMERGENCY_STOP_CONFIRMED',
      entityType: 'AssistantPlan',
      entityId: plan.planId,
      reason: executionResult,
      outcome: 'SUCCESS',
      dataLabel: 'MANUAL',
    });
    return {
      ok: true,
      plan,
      executionResult,
      details: { cancelledCount: res.modifiedCount, airborneContinuing: impact.airborneFlightsCount },
    };
  }

  // PUBLISH_ROUTE through Step 1 Workflow Engine
  const inboxCode = `ASST-${plan.planId.replace('PLAN-', '')}`;
  const item = await DecisionInboxItem.create({
    inboxCode,
    title: plan.summary,
    department: 'ROUTES',
    raisedByAgent: 'Executive Assistant',
    urgency: 'HIGH',
    summary: plan.summary,
    recommendation: 'Confirmed directly by MD via Executive Assistant.',
    actionType: 'PUBLISH_ROUTE',
    actionPayload: plan.payload,
    status: 'APPROVED',
    decidedByName: input.actor.fullName,
    decidedAt: new Date(),
    dataLabel: 'MANUAL',
  });

  const wf = await executeWorkflowForDecision(item, input.actor);
  item.workflowRunId = wf.workflowRun.runId;
  await item.save();

  await recordAuditEvent({
    actorUserId: input.actor.userId,
    actorRole: input.actor.role,
    actorName: input.actor.fullName,
    module: 'ASSISTANT',
    action: 'PLAN_CONFIRMED',
    entityType: 'AssistantPlan',
    entityId: plan.planId,
    reason: wf.executionResult,
    outcome: wf.workflowRun.overallStatus === 'COMPLETED_WITH_BLOCKERS' ? 'BLOCKED' : 'SUCCESS',
    dataLabel: 'MANUAL',
  });

  return {
    ok: true,
    plan,
    executionResult: wf.executionResult,
    details: { workflowRun: wf.workflowRun },
  };
}

export async function getExecutiveBriefing() {
  const [inbox, cash, fleet, updates, airborne] = await Promise.all([
    getInbox(),
    getCash(),
    getFleet(),
    getUpdatesSince(),
    getAirbornePassengers(),
  ]);

  const text = [
    `Good day, MD. You have ${inbox.pendingCount} pending decision(s) in the inbox.`,
    `Fleet: ${fleet.total} aircraft (${fleet.ready} ready, ${fleet.grounded} grounded).`,
    `Cash: INR ${cash.cashINR.toLocaleString('en-IN')}, outstanding loans: INR ${cash.totalOutstandingDebtINR.toLocaleString('en-IN')}, next EMIs tracked: ${cash.nextEmis.length}.`,
    `Airborne right now: ${airborne.airborneFlightsCount} flight(s) with ${airborne.airbornePassengers} passenger(s).`,
    `Recent updates logged: ${updates.count}.`,
  ].join(' ');

  return {
    spokenText: text,
    inbox,
    cash,
    fleet,
    updates,
    airborne,
    generatedAt: new Date().toISOString(),
  };
}

export async function runBoardMeeting(input: {
  topic: string;
  attendees: Array<'CFO' | 'COO' | 'CSO' | 'CHRO' | 'CCO' | 'BANK'>;
  actor: { userId?: string; role: string; fullName: string };
}) {
  const [cash, fleet, crew, inbox, airborne] = await Promise.all([
    getCash(),
    getFleet(),
    getCrewAvailability(),
    getInbox(),
    getAirbornePassengers(),
  ]);

  const statements: Array<{ speaker: string; role: string; view: string }> = [];
  for (const role of input.attendees) {
    if (role === 'CFO') {
      statements.push({
        speaker: 'CFO',
        role: 'Finance & Treasury',
        view: `Cash is INR ${cash.cashINR.toLocaleString('en-IN')} with INR ${cash.totalOutstandingDebtINR.toLocaleString('en-IN')} loan debt. Protect liquidity before committing new fixed costs.`,
      });
    } else if (role === 'COO') {
      statements.push({
        speaker: 'COO',
        role: 'Operations & Network',
        view: `Fleet has ${fleet.ready}/${fleet.total} READY aircraft; ${airborne.airborneFlightsCount} flight(s) airborne. Confirm slots and turnaround margins first.`,
      });
    } else if (role === 'CSO') {
      statements.push({
        speaker: 'Chief Safety Officer',
        role: 'Safety & Compliance',
        view: `${fleet.grounded} grounded tail(s) require clearance before dispatch. Safety always overrides commercial pressure.`,
      });
    } else if (role === 'CHRO') {
      statements.push({
        speaker: 'CHRO',
        role: 'Crew & People',
        view: `Active valid crew pool: ${crew.captains} captains, ${crew.firstOfficers} first officers, ${crew.cabinCrew} cabin crew. Plan training lead times ahead of growth.`,
      });
    } else if (role === 'CCO') {
      statements.push({
        speaker: 'CCO',
        role: 'Commercial & Pricing',
        view: `${inbox.pendingCount} decision(s) await MD action. Focus capacity on high-load corridors with dynamic fare buckets.`,
      });
    } else if (role === 'BANK') {
      statements.push({
        speaker: 'Bank Representative',
        role: 'Independent Lender',
        view: `With deferred ticket revenue INR ${cash.deferredRevenueINR.toLocaleString('en-IN')}, we require collateral coverage ≥ 1.2x and zero missed EMIs for base rates.`,
      });
    }
  }

  await recordAuditEvent({
    actorUserId: input.actor.userId,
    actorRole: input.actor.role,
    actorName: input.actor.fullName,
    module: 'BOARD_MEETING',
    action: 'MEETING_MINUTES_SAVED',
    entityType: 'Meeting',
    entityId: `MTG-${Date.now()}`,
    reason: `Topic: ${input.topic} | Attendees: ${input.attendees.join(', ')}`,
    outcome: 'SUCCESS',
    dataLabel: 'MANUAL',
  });

  return { topic: input.topic, statements, recordedAt: new Date().toISOString() };
}
