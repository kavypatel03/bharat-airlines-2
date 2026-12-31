import crypto from 'crypto';
import { AutopilotState, DecisionInboxItem } from '../models/DecisionInbox';
import { BookingOrder, FlightSchedule } from '../models/Commercial';
import { AircraftTail } from '../models/Airworthiness';
import { SimulationClock } from '../models/SimulationClock';
import { evaluateApprovalRequirement, type PolicyActionCategory } from '../models/ApprovalPolicy';
import { computeTrialBalance, postJournalEntry } from './doubleEntryEngine';
import { resolveCabinFare, type CabinClass } from './cabinPricing';

type Segment = 'STUDENT' | 'FAMILY' | 'CORPORATE' | 'SENIOR' | 'TOURIST' | 'MIGRANT_WORKER';

const SEGMENTS: Array<{ type: Segment; budgetINR: number; priceWeight: number; serviceWeight: number; loyaltyBonus: number }> = [
  { type: 'STUDENT', budgetINR: 13000, priceWeight: 0.85, serviceWeight: 0.15, loyaltyBonus: 0.08 },
  { type: 'FAMILY', budgetINR: 22000, priceWeight: 0.6, serviceWeight: 0.4, loyaltyBonus: 0.12 },
  { type: 'CORPORATE', budgetINR: 42000, priceWeight: 0.25, serviceWeight: 0.75, loyaltyBonus: 0.18 },
  { type: 'SENIOR', budgetINR: 24000, priceWeight: 0.45, serviceWeight: 0.55, loyaltyBonus: 0.15 },
  { type: 'TOURIST', budgetINR: 28000, priceWeight: 0.55, serviceWeight: 0.45, loyaltyBonus: 0.1 },
  { type: 'MIGRANT_WORKER', budgetINR: 14500, priceWeight: 0.88, serviceWeight: 0.12, loyaltyBonus: 0.07 },
];

const SUGGESTED_ROUTES = [
  { flightNumber: 'BH510', originIata: 'BOM', destinationIata: 'SIN', aircraftModel: 'A350-900', seatsTotal: 280, baseFareINR: 18500, durationHrs: 5.5 },
  { flightNumber: 'BH201', originIata: 'DEL', destinationIata: 'LHR', aircraftModel: 'B787-9', seatsTotal: 290, baseFareINR: 34000, durationHrs: 9.4 },
  { flightNumber: 'BH612', originIata: 'BLR', destinationIata: 'SIN', aircraftModel: 'A320neo', seatsTotal: 180, baseFareINR: 15500, durationHrs: 4.6 },
];

function logisticChoiceProb(bharatPrice: number, competitorPrice: number, seg: (typeof SEGMENTS)[number]): number {
  const priceDiffNorm = (competitorPrice - bharatPrice) / Math.max(1000, competitorPrice);
  const serviceAdvantage = 0.12; // Transparent tax-included fare + regional hospitality score
  const logit = seg.priceWeight * (priceDiffNorm * 4.5) + seg.serviceWeight * serviceAdvantage + seg.loyaltyBonus;
  return 1 / (1 + Math.exp(-logit));
}

function makeSimPnr(): string {
  return 'SM' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

export async function ensureAutopilotState() {
  return AutopilotState.findOneAndUpdate(
    { singletonKey: 'AUTOPILOT' },
    { $setOnInsert: { singletonKey: 'AUTOPILOT', enabled: true, cycleCount: 0, totalMlBookings: 0, recentAgentLogs: [], mdUpdates: [] } },
    { upsert: true, returnDocument: 'after' }
  );
}

/**
 * Policy-aware router for autonomous agent actions.
 * Only queues a DecisionInboxItem when ApprovalPolicy requires MD sign-off;
 * otherwise runs silently and records an MD update.
 */
export async function routeActionByPolicy(input: {
  category: PolicyActionCategory;
  inboxCode: string;
  title: string;
  department: 'FLEET' | 'ROUTES' | 'PRICING' | 'FINANCE' | 'SAFETY' | 'CREW';
  raisedByAgent: string;
  summary: string;
  recommendation: string;
  actionType?: 'PUBLISH_ROUTE' | 'LEASE_AIRCRAFT' | 'PURCHASE_AIRCRAFT' | 'SAFETY_ALERT' | 'PRICING_REVIEW';
  actionPayload?: Record<string, unknown>;
  amountINR?: number;
  headcount?: number;
  bestCaseINR?: number;
  expectedCaseINR?: number;
  worstCaseINR?: number;
}): Promise<{ queuedInbox: boolean; reason: string }> {
  const decision = await evaluateApprovalRequirement({
    category: input.category,
    amountINR: input.amountINR,
    headcount: input.headcount,
  });

  if (!decision.needsApproval) {
    await AutopilotState.findOneAndUpdate(
      { singletonKey: 'AUTOPILOT' },
      {
        $setOnInsert: { singletonKey: 'AUTOPILOT', enabled: true, cycleCount: 0, totalMlBookings: 0, recentAgentLogs: [] },
        $push: {
          mdUpdates: {
            $each: [
              {
                at: new Date(),
                source: input.raisedByAgent,
                severity: 'INFO',
                title: input.title,
                message: `${input.summary} (${decision.reason})`,
                dataLabel: 'SIMULATED',
              },
            ],
            $slice: -50,
          },
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    return { queuedInbox: false, reason: decision.reason };
  }

  const exists = await DecisionInboxItem.exists({ inboxCode: input.inboxCode.toUpperCase() });
  if (!exists && input.actionType) {
    await DecisionInboxItem.create({
      inboxCode: input.inboxCode.toUpperCase(),
      title: input.title,
      department: input.department,
      raisedByAgent: input.raisedByAgent,
      urgency: 'HIGH',
      summary: input.summary,
      recommendation: input.recommendation,
      actionType: input.actionType,
      actionPayload: input.actionPayload ?? {},
      bestCaseINR: input.bestCaseINR ?? 0,
      expectedCaseINR: input.expectedCaseINR ?? 0,
      worstCaseINR: input.worstCaseINR ?? 0,
      status: 'PENDING',
      dataLabel: 'ESTIMATED',
    });
  }
  return { queuedInbox: true, reason: decision.reason };
}

export async function runAutonomousCycle(): Promise<{
  cycle: number;
  mlBookingsCreated: number;
  proposalsQueued: number;
  logsAdded: number;
}> {
  const state = await ensureAutopilotState();
  const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
  const simDate = clock?.simTime ?? new Date();
  const newLogs: Array<{ at: Date; agentName: string; action: string; detail: string; dataLabel: 'SIMULATED' | 'ESTIMATED' }> = [];
  let mlBookingsCreated = 0;
  let proposalsQueued = 0;

  // 1. ML Customer-Choice Demand Simulation Agent
  const flights = await FlightSchedule.find({ status: 'SCHEDULED', seatsAvailable: { $gt: 0 } }).lean();
  if (flights.length > 0) {
    const attempts = 2;
    for (let i = 0; i < attempts; i++) {
      const flight = flights[Math.floor(Math.random() * flights.length)];
      const seg = SEGMENTS[Math.floor(Math.random() * SEGMENTS.length)];
      const cabinClass: CabinClass =
        seg.type === 'CORPORATE'
          ? Math.random() < 0.45 ? 'BUSINESS' : 'PREMIUM_ECONOMY'
          : seg.type === 'TOURIST' && Math.random() < 0.35
            ? 'PREMIUM_ECONOMY'
            : 'ECONOMY';
      const quote = resolveCabinFare(flight, cabinClass);
      const baseFareINR = quote.baseFareINR;
      const taxINR = quote.taxINR;
      const totalINR = quote.totalPriceWithTaxesINR;
      // Simulated competitor baseline +/- 10%
      const competitorINR = Math.round(totalINR * (0.94 + Math.random() * 0.18));
      const choiceProb = logisticChoiceProb(totalINR, competitorINR, seg);

      if (totalINR <= seg.budgetINR && Math.random() < choiceProb) {
        const reserved = await FlightSchedule.findOneAndUpdate(
          { _id: flight._id, seatsAvailable: { $gte: 1 } },
          { $inc: { seatsAvailable: -1 } },
          { returnDocument: 'after' }
        );
        if (reserved) {
          const pnr = makeSimPnr();
          const je = await postJournalEntry({
            simDate,
            description: `ML simulated ticket (${seg.type}, ${cabinClass}) on ${flight.flightNumber} PNR ${pnr}`,
            sourceModule: 'ML_DEMAND_SIM',
            referenceType: 'BOOKING',
            referenceId: pnr,
            postedByRole: 'SYSTEM',
            postedByName: 'ML Customer-Choice Model',
            dataLabel: 'SIMULATED',
            lines: [
              { accountCode: '1010', debitINR: totalINR, creditINR: 0, memo: 'Simulated cash received' },
              { accountCode: '2100', debitINR: 0, creditINR: baseFareINR, memo: `Deferred ticket revenue (${cabinClass})` },
              { accountCode: '2200', debitINR: 0, creditINR: taxINR, memo: `GST payable (${quote.gstRatePct}%)` },
            ],
          });
          await BookingOrder.create({
            pnr,
            flightScheduleId: flight._id,
            flightNumber: flight.flightNumber,
            originIata: flight.originIata,
            destinationIata: flight.destinationIata,
            customerEmail: `${seg.type.toLowerCase()}.sim@bharatairlines.local`,
            passengers: [{ fullName: `${seg.type.replace('_', ' ')} Traveller (ML)` }],
            seatCount: 1,
            cabinClass,
            baseFareINR,
            taxINR,
            totalINR,
            paymentStatus: 'CAPTURED',
            ticketStatus: 'ISSUED',
            paymentLedgerEntryNumber: je.entryNumber,
            dataLabel: 'SIMULATED',
          });
          mlBookingsCreated += 1;
          newLogs.push({
            at: new Date(),
            agentName: 'ML Customer-Choice Agent',
            action: 'TICKET_BOOKED',
            detail: `${seg.type} (${cabinClass}) chose ${flight.flightNumber} (p=${(choiceProb * 100).toFixed(0)}% vs competitor ₹${competitorINR.toLocaleString('en-IN')}) → PNR ${pnr}.`,
            dataLabel: 'SIMULATED',
          });
        }
      }
    }
  }

  // 2. AI Route & Network Advisor (NEVER publishes silently — respects ApprovalPolicy!)
  for (const candidate of SUGGESTED_ROUTES) {
    const existsFlight = await FlightSchedule.findOne({ flightNumber: candidate.flightNumber }).lean();
    const existsInbox = await DecisionInboxItem.findOne({ inboxCode: `INB-RT-${candidate.flightNumber}` }).lean();
    if (!existsFlight && !existsInbox) {
      const routed = await routeActionByPolicy({
        category: 'NEW_INTL_ROUTE_OR_HUB',
        inboxCode: `INB-RT-${candidate.flightNumber}`,
        title: `Open New Route: ${candidate.originIata} → ${candidate.destinationIata} (${candidate.flightNumber})`,
        department: 'ROUTES',
        raisedByAgent: 'AI Route & Network Advisor',
        summary: `Strong hub connectivity gap detected on ${candidate.originIata} → ${candidate.destinationIata} using ${candidate.aircraftModel}.`,
        recommendation: `Approve publishing ${candidate.flightNumber} (${candidate.seatsTotal} seats, base ₹${candidate.baseFareINR.toLocaleString('en-IN')}). Once approved, it appears live on Customer Web.`,
        actionType: 'PUBLISH_ROUTE',
        actionPayload: candidate,
        bestCaseINR: candidate.seatsTotal * candidate.baseFareINR * 0.88,
        expectedCaseINR: candidate.seatsTotal * candidate.baseFareINR * 0.72,
        worstCaseINR: candidate.seatsTotal * candidate.baseFareINR * 0.48,
      });
      if (routed.queuedInbox) {
        proposalsQueued += 1;
        newLogs.push({
          at: new Date(),
          agentName: 'AI Route Advisor',
          action: 'DECISION_QUEUED',
          detail: `Queued route proposal ${candidate.flightNumber} (${candidate.originIata}→${candidate.destinationIata}) in MD Decision Inbox.`,
          dataLabel: 'ESTIMATED',
        });
      }
      break;
    }
  }

  // 3. AI Fleet Advisor (proposes leasing an A350-900 when fleet < 2 — respects ApprovalPolicy!)
  const tailCount = await AircraftTail.countDocuments();
  const fleetInbox = await DecisionInboxItem.findOne({ inboxCode: 'INB-FLT-A350-1' }).lean();
  if (tailCount < 2 && !fleetInbox) {
    const routed = await routeActionByPolicy({
      category: 'LEASE_AIRCRAFT',
      inboxCode: 'INB-FLT-A350-1',
      title: 'Lease Widebody Flagship: Airbus A350-900 (VT-BHB)',
      department: 'FLEET',
      raisedByAgent: 'AI Fleet Advisor',
      summary: `Current fleet has ${tailCount} tail(s). International long-haul expansion (LHR/SIN/SYD) requires a composite widebody.`,
      recommendation: 'Approve dry-lease of 1× A350-900 (est. ₹3.5 Cr/month lease + maintenance reserve). Check rated pilots before dispatch.',
      actionType: 'LEASE_AIRCRAFT',
      actionPayload: { registration: 'VT-BHB', modelCode: 'A350-900', maintenanceReserveINR: 35_000_000 },
      bestCaseINR: 180_000_000,
      expectedCaseINR: 95_000_000,
      worstCaseINR: -42_000_000,
    });
    if (routed.queuedInbox) {
      proposalsQueued += 1;
      newLogs.push({
        at: new Date(),
        agentName: 'AI Fleet Advisor',
        action: 'DECISION_QUEUED',
        detail: 'Queued A350-900 (VT-BHB) lease proposal for MD review.',
        dataLabel: 'ESTIMATED',
      });
    }
  }

  // 4. AI Maintenance Control (MCC) Monitor
  const tails = await AircraftTail.find().lean();
  const noGoCount = tails.reduce((acc, t) => acc + t.defects.filter((d) => !d.resolved && d.severity === 'NO_GO').length, 0);
  newLogs.push({
    at: new Date(),
    agentName: 'AI Maintenance Control (MCC)',
    action: noGoCount > 0 ? 'DISPATCH_ALERT' : 'FLEET_HEALTHY',
    detail: noGoCount > 0 ? `${noGoCount} open NO_GO defect(s) blocking dispatch.` : `All ${tails.length} aircraft clear of NO_GO defects.`,
    dataLabel: 'SIMULATED',
  });

  // 5. AI CFO Treasury Monitor
  const tb = await computeTrialBalance();
  newLogs.push({
    at: new Date(),
    agentName: 'AI CFO Advisor',
    action: 'CASH_MONITOR',
    detail: `Cash ₹${tb.highlights.cashReceivedBalanceINR.toLocaleString('en-IN')} | Deferred Rev ₹${tb.highlights.deferredTicketRevenueINR.toLocaleString('en-IN')} | Balanced: ${tb.balanced ? 'YES' : 'NO'}.`,
    dataLabel: 'SIMULATED',
  });

  state.cycleCount += 1;
  state.totalMlBookings += mlBookingsCreated;
  state.lastCycleAt = new Date();
  state.recentAgentLogs = [...newLogs, ...state.recentAgentLogs].slice(0, 40);
  await state.save();

  return { cycle: state.cycleCount, mlBookingsCreated, proposalsQueued, logsAdded: newLogs.length };
}

let autopilotTimer: NodeJS.Timeout | null = null;
export function startAutopilotLoop(): void {
  if (autopilotTimer) return;
  autopilotTimer = setInterval(() => {
    void AutopilotState.findOne({ singletonKey: 'AUTOPILOT' })
      .lean()
      .then((s) => {
        if (!s || s.enabled) return runAutonomousCycle();
        return undefined;
      })
      .catch(() => {});
  }, 60_000); // Every 60s on live server
}
