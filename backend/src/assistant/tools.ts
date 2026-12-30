import { AircraftTail } from '../models/Airworthiness';
import { BookingOrder, FlightSchedule } from '../models/Commercial';
import { CrewMember } from '../models/CrewDuty';
import { AutopilotState, DecisionInboxItem } from '../models/DecisionInbox';
import { Loan } from '../models/Loan';
import { SimulationClock } from '../models/SimulationClock';
import { computeTrialBalance } from '../core/doubleEntryEngine';
import { computeLivePosition } from '../core/flightLifecycle';

export async function getSimTime(): Promise<Date> {
  const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).select('simTime').lean();
  return clock?.simTime ? new Date(clock.simTime) : new Date();
}

export async function getFleet() {
  const tails = await AircraftTail.find().sort({ registration: 1 }).lean();
  return {
    total: tails.length,
    ready: tails.filter((t) => t.operationalStatus === 'READY').length,
    grounded: tails.filter((t) => t.operationalStatus === 'GROUNDED').length,
    inPreparation: tails.filter((t) => t.operationalStatus === 'IN_PREPARATION').length,
    aircraft: tails.map((t) => ({
      registration: t.registration,
      modelCode: t.modelCode,
      ownership: t.ownership,
      operationalStatus: t.operationalStatus,
      baseAirportIata: t.baseAirportIata,
      openNoGoDefects: t.defects.filter((d) => !d.resolved && d.severity === 'NO_GO').length,
    })),
  };
}

export async function getFreeAircraft(modelCode?: string) {
  const query: Record<string, unknown> = { operationalStatus: 'READY' };
  if (modelCode) query.modelCode = modelCode;
  const tails = await AircraftTail.find(query).lean();
  const free = tails.filter((t) => !t.defects.some((d) => !d.resolved && d.severity === 'NO_GO'));
  return {
    count: free.length,
    aircraft: free.map((t) => ({
      registration: t.registration,
      modelCode: t.modelCode,
      baseAirportIata: t.baseAirportIata,
    })),
  };
}

export async function getRoutes() {
  const flights = await FlightSchedule.find({ status: { $ne: 'CANCELLED' } })
    .select('originIata destinationIata flightNumber aircraftRegistration')
    .lean();
  const routeMap = new Map<string, { route: string; flightCount: number; flightNumbers: string[] }>();
  for (const f of flights) {
    const key = `${f.originIata}-${f.destinationIata}`;
    const existing = routeMap.get(key) ?? { route: key, flightCount: 0, flightNumbers: [] };
    existing.flightCount += 1;
    if (!existing.flightNumbers.includes(f.flightNumber)) existing.flightNumbers.push(f.flightNumber);
    routeMap.set(key, existing);
  }
  return [...routeMap.values()];
}

export async function getFlightsOnRoute(origin: string, destination: string, via?: string) {
  const o = origin.toUpperCase();
  const d = destination.toUpperCase();
  const direct = await FlightSchedule.find({
    originIata: o,
    destinationIata: d,
    status: { $ne: 'CANCELLED' },
  }).lean();

  const legs: typeof direct = [...direct];
  if (via) {
    const v = via.toUpperCase();
    const leg1 = await FlightSchedule.find({ originIata: o, destinationIata: v, status: { $ne: 'CANCELLED' } }).lean();
    const leg2 = await FlightSchedule.find({ originIata: v, destinationIata: d, status: { $ne: 'CANCELLED' } }).lean();
    legs.push(...leg1, ...leg2);
  }

  const distinctFlightNumbers = [...new Set(legs.map((f) => f.flightNumber))];
  return {
    originIata: o,
    destinationIata: d,
    viaIata: via ? via.toUpperCase() : null,
    existingCount: distinctFlightNumbers.length,
    flightNumbers: distinctFlightNumbers,
    scheduledRows: legs.length,
  };
}

export async function getCrewAvailability(baseAirportIata?: string) {
  const simTime = await getSimTime();
  const query: Record<string, unknown> = {
    active: true,
    medicalValidUntil: { $gt: simTime },
    licenceValidUntil: { $gt: simTime },
  };
  if (baseAirportIata) query.baseAirportIata = baseAirportIata.toUpperCase();
  const crew = await CrewMember.find(query).lean();
  return {
    total: crew.length,
    captains: crew.filter((c) => c.role === 'CAPTAIN').length,
    firstOfficers: crew.filter((c) => c.role === 'FIRST_OFFICER').length,
    cabinCrew: crew.filter((c) => c.role === 'CABIN_CREW').length,
  };
}

export async function getCash() {
  const tb = await computeTrialBalance();
  const loans = await Loan.find({ status: 'ACTIVE' }).lean();
  const totalOutstandingDebtINR = loans.reduce((s, l) => s + l.outstandingPrincipalINR, 0);
  const nextEmis = loans
    .map((l) => {
      const next = l.repaymentSchedule.find((r) => r.status === 'PENDING');
      return next ? { loanCode: l.loanCode, dueDate: next.dueDate, emiINR: next.emiINR } : null;
    })
    .filter(Boolean);

  return {
    cashINR: tb.highlights.cashReceivedBalanceINR,
    deferredRevenueINR: tb.highlights.deferredTicketRevenueINR,
    flownRevenueINR: tb.highlights.flownPassengerRevenueINR,
    balanced: tb.balanced,
    totalOutstandingDebtINR,
    nextEmis,
  };
}

export async function getInbox() {
  const pending = await DecisionInboxItem.find({ status: 'PENDING' })
    .sort({ createdAt: -1 })
    .lean();
  return {
    pendingCount: pending.length,
    items: pending.map((i) => ({
      inboxCode: i.inboxCode,
      title: i.title,
      department: i.department,
      urgency: i.urgency,
      actionType: i.actionType,
      recommendation: i.recommendation,
    })),
  };
}

export async function getUpdatesSince(sinceIso?: string) {
  const state = await AutopilotState.findOne({ singletonKey: 'AUTOPILOT' }).lean();
  const all = state?.mdUpdates ?? [];
  const filtered = sinceIso
    ? all.filter((u) => new Date(u.at).getTime() >= new Date(sinceIso).getTime())
    : all.slice(-10);
  return { count: filtered.length, updates: filtered };
}

export async function getAirbornePassengers() {
  const simTime = await getSimTime();
  const flights = await FlightSchedule.find({ status: { $ne: 'CANCELLED' } }).lean();
  const airborneFlights = flights.filter((f) => computeLivePosition(f, simTime).isAirborne);
  const airborneIds = airborneFlights.map((f) => f._id);

  const bookings = airborneIds.length
    ? await BookingOrder.find({ flightScheduleId: { $in: airborneIds }, ticketStatus: 'ISSUED' })
        .select('seatCount')
        .lean()
    : [];

  const airbornePassengers = bookings.reduce((s, b) => s + (b.seatCount || 1), 0);
  const notDeparted = flights.filter((f) => {
    const st = computeLivePosition(f, simTime).status;
    return st === 'SCHEDULED' || st === 'CHECK_IN' || st === 'BOARDING';
  });

  const nonDepartedIds = notDeparted.map((f) => f._id);
  const affectedBookings = nonDepartedIds.length
    ? await BookingOrder.find({ flightScheduleId: { $in: nonDepartedIds }, ticketStatus: 'ISSUED' })
        .select('seatCount totalINR')
        .lean()
    : [];

  const affectedPassengers = affectedBookings.reduce((s, b) => s + (b.seatCount || 1), 0);
  const estimatedCompensationINR = Math.round(
    affectedBookings.reduce((s, b) => s + (b.totalINR || 0) * 1.1, 0)
  );

  return {
    airborneFlightsCount: airborneFlights.length,
    airborneFlightNumbers: airborneFlights.map((f) => f.flightNumber),
    airbornePassengers,
    cancellableFlightsCount: notDeparted.length,
    affectedPassengers,
    estimatedCompensationINR,
  };
}
