import { Router } from 'express';
import { z } from 'zod';
import { AircraftTail } from '../models/Airworthiness';
import { BookingOrder, FlightSchedule, ServiceRecoveryCase } from '../models/Commercial';
import { CrewMember, RosterAssignmentCheck } from '../models/CrewDuty';
import { SimulationClock } from '../models/SimulationClock';
import { AuditEvent } from '../models/AuditEvent';
import { AutopilotState, DecisionInboxItem } from '../models/DecisionInbox';
import { ReadinessItem } from '../models/Readiness';
import { computeTrialBalance } from '../core/doubleEntryEngine';
import { requireAuth, requireRoles, type AuthedRequest } from '../core/rbac';
import { wrapWithDataLabel } from '../core/dataEnvelope';
import { recordAuditEvent } from '../core/auditEngine';
import { pushMdUpdate } from '../core/workflowEngine';
import { AIRPORTS, interpolateGreatCircle } from '../core/flightLifecycle';

export const occDesksRouter = Router();

interface WeatherWarning {
  warningId: string;
  airportIata: string;
  condition: string;
  severity: 'ADVISORY' | 'MODERATE' | 'SEVERE';
  affectedFlights: string[];
  predictedDelayMinutes: number;
  createdAt: string;
}

const weatherWarnings: WeatherWarning[] = [];

const FUEL_PRICES_INR_PER_LITER: Array<{ airportIata: string; supplier: string; priceINR: number }> = [
  { airportIata: 'DEL', supplier: 'IOCL Aviation', priceINR: 94.5 },
  { airportIata: 'BOM', supplier: 'HPCL Aviation', priceINR: 92.8 },
  { airportIata: 'BLR', supplier: 'BPCL Aviation', priceINR: 96.2 },
  { airportIata: 'DXB', supplier: 'ENOC Jet Fuel', priceINR: 81.4 },
  { airportIata: 'SIN', supplier: 'Shell Aviation SG', priceINR: 84.9 },
  { airportIata: 'LHR', supplier: 'bp Air UK', priceINR: 103.6 },
];

const HOTEL_ALLOCATIONS = [
  { city: 'DEL', hotel: 'Aerocity Transit Suites', roomLimit: 40, roomsUsed: 6, backupHotel: 'Mahipalpur Express Inn', pricePerNightINR: 4200 },
  { city: 'BOM', hotel: 'Andheri Terminal Hotel', roomLimit: 35, roomsUsed: 4, backupHotel: 'Vile Parle Comfort Stay', pricePerNightINR: 4600 },
  { city: 'DXB', hotel: 'Deira Airport Plaza', roomLimit: 30, roomsUsed: 8, backupHotel: 'Al Garhoud Lodge', pricePerNightINR: 6800 },
  { city: 'SIN', hotel: 'Changi East Residency', roomLimit: 25, roomsUsed: 2, backupHotel: 'Tampines Business Hotel', pricePerNightINR: 8200 },
];

async function getSimTime(): Promise<Date> {
  const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).select('simTime').lean();
  return clock?.simTime ? new Date(clock.simTime) : new Date();
}

// Fast single-roundtrip OCC Overview Snapshot (replaces 5 separate requests)
occDesksRouter.get('/occ/snapshot', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const now = new Date();
  const [flights, apState, pendingInboxCount, tb, readinessItems, clock] = await Promise.all([
    FlightSchedule.find({ status: { $ne: 'CANCELLED' } })
      .select('flightNumber originIata destinationIata departureUtc arrivalUtc aircraftRegistration aircraftModel seatsAvailable seatsTotal status')
      .sort({ departureUtc: 1 })
      .limit(200)
      .lean(),
    AutopilotState.findOne({ singletonKey: 'AUTOPILOT' })
      .select('enabled totalMlBookings recentAgentLogs')
      .lean(),
    DecisionInboxItem.countDocuments({ status: 'PENDING' }),
    computeTrialBalance(),
    ReadinessItem.find({ mandatory: true }).select('status evidenceVerified').lean(),
    SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).select('simTime mode').lean(),
  ]);

  const blockersCount = readinessItems.filter((i) => i.status !== 'APPROVED' || !i.evidenceVerified).length;

  res.json(
    wrapWithDataLabel(
      {
        flights,
        pendingInboxCount,
        mlBookings: apState?.totalMlBookings ?? 0,
        autopilotEnabled: apState?.enabled ?? false,
        cashINR: tb.highlights.cashReceivedBalanceINR,
        balanced: tb.balanced,
        gatePassed: blockersCount === 0 && readinessItems.length > 0,
        gateBlockers: blockersCount,
        recentLogs: (apState?.recentAgentLogs ?? []).slice(0, 6),
        simClock: {
          simTime: (clock?.simTime ?? now).toISOString(),
          realWallTime: now.toISOString(),
          mode: clock?.mode ?? 'PAUSED',
        },
      },
      { dataLabel: 'SIMULATED', source: 'occ-snapshot' }
    )
  );
});

// 1. Network control
occDesksRouter.get('/occ/network', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const flights = await FlightSchedule.find({ status: { $ne: 'CANCELLED' } }).sort({ aircraftRegistration: 1, departureUtc: 1 }).lean();
  const byTail = new Map<string, typeof flights>();
  for (const f of flights) {
    const arr = byTail.get(f.aircraftRegistration) ?? [];
    arr.push(f);
    byTail.set(f.aircraftRegistration, arr);
  }
  const slotConflicts: string[] = [];
  for (const [reg, list] of byTail.entries()) {
    for (let i = 1; i < list.length; i++) {
      const prevArr = new Date(list[i - 1].estimatedArrivalUtc ?? list[i - 1].arrivalUtc).getTime();
      const nextDep = new Date(list[i].estimatedDepartureUtc ?? list[i].departureUtc).getTime();
      if (nextDep - prevArr < 45 * 60_000) {
        slotConflicts.push(`${reg}: ${list[i - 1].flightNumber} -> ${list[i].flightNumber} turnaround < 45m`);
      }
    }
  }
  res.json(wrapWithDataLabel({ rotationCount: byTail.size, flightCount: flights.length, slotConflicts, delayedCount: flights.filter((f) => (f.delayMinutes ?? 0) > 0).length }, { dataLabel: 'SIMULATED', source: 'occ-network' }));
});

// 2. Grounded aircraft (AOG)
occDesksRouter.get('/occ/aog', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const tails = await AircraftTail.find().lean();
  const readyReplacement = tails.find((t) => t.operationalStatus === 'READY' && !t.defects.some((d) => !d.resolved && d.severity === 'NO_GO'));
  const grounded = tails
    .filter((t) => t.operationalStatus === 'GROUNDED' || t.defects.some((d) => !d.resolved && d.severity === 'NO_GO'))
    .map((t) => ({
      registration: t.registration,
      modelCode: t.modelCode,
      baseAirportIata: t.baseAirportIata,
      openDefects: t.defects.filter((d) => !d.resolved),
      sparePartEtaHours: 14,
      replacementAircraft: readyReplacement?.registration ?? 'NONE_AVAILABLE',
    }));
  res.json(wrapWithDataLabel({ aogCount: grounded.length, grounded }, { dataLabel: 'SIMULATED', source: 'occ-aog' }));
});

// 3. Early delay warning
occDesksRouter.get('/occ/early-warnings', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const flights = await FlightSchedule.find({ status: { $in: ['SCHEDULED', 'CHECK_IN', 'BOARDING'] } }).lean();
  const inboundRisks = flights
    .filter((f) => (f.delayMinutes ?? 0) > 0 || f.delayedByFlightNumber)
    .map((f) => ({
      flightNumber: f.flightNumber,
      originIata: f.originIata,
      destinationIata: f.destinationIata,
      predictedDelayMinutes: f.delayMinutes ?? 0,
      reason: f.delayReason || `Inbound delay from ${f.delayedByFlightNumber}`,
    }));
  res.json(wrapWithDataLabel({ weatherWarnings, inboundRisks, totalWarnings: weatherWarnings.length + inboundRisks.length }, { dataLabel: 'SIMULATED', source: 'occ-early-warning' }));
});

occDesksRouter.post('/occ/early-warnings/weather', requireAuth, requireRoles('MD', 'SAFETY'), async (req, res) => {
  const schema = z.object({
    airportIata: z.string().length(3),
    condition: z.string().min(3),
    severity: z.enum(['ADVISORY', 'MODERATE', 'SEVERE']),
    predictedDelayMinutes: z.number().int().min(10).max(360),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide airportIata, condition, severity, predictedDelayMinutes.' });
    return;
  }
  const iata = parsed.data.airportIata.toUpperCase();
  const affected = await FlightSchedule.find({
    status: { $in: ['SCHEDULED', 'CHECK_IN', 'BOARDING'] },
    $or: [{ originIata: iata }, { destinationIata: iata }],
  })
    .select('flightNumber')
    .lean();

  const warning: WeatherWarning = {
    warningId: `WX-${Date.now()}`,
    airportIata: iata,
    condition: parsed.data.condition,
    severity: parsed.data.severity,
    affectedFlights: affected.map((f) => f.flightNumber),
    predictedDelayMinutes: parsed.data.predictedDelayMinutes,
    createdAt: new Date().toISOString(),
  };
  weatherWarnings.unshift(warning);
  await pushMdUpdate({
    source: 'Early Delay Warning',
    severity: parsed.data.severity === 'SEVERE' ? 'BLOCKED' : 'ACTION_REQUIRED',
    title: `Weather Warning at ${iata}: ${parsed.data.condition}`,
    message: `Predicted +${parsed.data.predictedDelayMinutes}m delay affecting ${warning.affectedFlights.length} upcoming flight(s). Warning raised before actual departure delay.`,
    dataLabel: 'SIMULATED',
  });
  res.status(201).json(wrapWithDataLabel(warning, { dataLabel: 'SIMULATED', source: 'occ-early-warning' }));
});

// 4. Flight plan & dispatch release (safety-gated)
occDesksRouter.post('/occ/dispatch-release/:flightNumber/release', requireAuth, requireRoles('MD', 'SAFETY'), async (req: AuthedRequest, res) => {
  const flightNumber = String(req.params.flightNumber).toUpperCase();
  const flight = await FlightSchedule.findOne({ flightNumber }).lean();
  if (!flight) {
    res.status(404).json({ error: `Flight ${flightNumber} not found.` });
    return;
  }
  const tail = await AircraftTail.findOne({ registration: flight.aircraftRegistration }).lean();
  const blockers: string[] = [];
  if (!tail) blockers.push(`Aircraft ${flight.aircraftRegistration} not registered in Airworthiness.`);
  if (tail?.operationalStatus === 'GROUNDED') blockers.push(`Aircraft ${flight.aircraftRegistration} is GROUNDED.`);
  if (tail?.defects.some((d) => !d.resolved && d.severity === 'NO_GO')) {
    blockers.push(`Aircraft ${flight.aircraftRegistration} has open NO_GO defect(s).`);
  }
  if (flight.waitingForCrew) blockers.push(`Flight ${flightNumber} is flagged waitingForCrew.`);

  if (blockers.length > 0) {
    await recordAuditEvent({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      module: 'DISPATCH_RELEASE',
      action: 'RELEASE_BLOCKED',
      entityType: 'FlightSchedule',
      entityId: flightNumber,
      reason: blockers.join(' | '),
      outcome: 'BLOCKED',
      dataLabel: 'MANUAL',
    });
    res.status(409).json({ error: 'Dispatch release blocked by safety checks.', blockers });
    return;
  }

  const origin = AIRPORTS[flight.originIata] ?? AIRPORTS.DEL;
  const dest = AIRPORTS[flight.destinationIata] ?? AIRPORTS.DXB;
  const { distanceKm } = interpolateGreatCircle(origin, dest, 0.5);
  const tripFuelKg = Math.round(distanceKm * 4.2);
  const reserveFuelKg = Math.round(tripFuelKg * 0.15 + 1500);
  const alternate = flight.destinationIata === 'DXB' ? 'AUH' : flight.destinationIata === 'DEL' ? 'BOM' : 'DEL';

  res.json(
    wrapWithDataLabel(
      {
        released: true,
        flightNumber,
        aircraftRegistration: flight.aircraftRegistration,
        route: `${flight.originIata}-${flight.destinationIata}`,
        alternateAirportIata: alternate,
        distanceKm,
        tripFuelKg,
        reserveFuelKg,
        totalFuelKg: tripFuelKg + reserveFuelKg,
        estimatedTakeoffWeightKg: 62000 + tripFuelKg + reserveFuelKg + flight.seatsTotal * 75,
        releasedBy: req.user!.fullName,
      },
      { dataLabel: 'MANUAL', source: 'occ-dispatch-release' }
    )
  );
});

// 5. Crisis desk
occDesksRouter.get('/occ/crisis', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const logs = await AuditEvent.find({ action: { $regex: /EMERGENCY|CRISIS|STOP/i } }).sort({ createdAt: -1 }).limit(20).lean();
  res.json(
    wrapWithDataLabel(
      {
        checklist: [
          { step: 'Activate ERP command bridge', owner: 'COO', done: false },
          { step: 'Confirm airborne aircraft safety & fuel endurance', owner: 'Dispatch', done: false },
          { step: 'Notify DGCA / airport authorities if incident declared', owner: 'CSO', done: false },
          { step: 'Open passenger family assistance & rebooking line', owner: 'Customer Care', done: false },
        ],
        recentEvents: logs,
      },
      { dataLabel: 'MANUAL', source: 'occ-crisis' }
    )
  );
});

// 6. Security desk
occDesksRouter.get('/occ/security', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const alerts = await AuditEvent.find({ outcome: 'BLOCKED' }).sort({ createdAt: -1 }).limit(20).lean();
  res.json(wrapWithDataLabel({ openAlerts: alerts.length, alerts }, { dataLabel: 'REAL', source: 'occ-security' }));
});

// 7. Daily performance report
occDesksRouter.get('/occ/daily-report', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const simTime = await getSimTime();
  const [flights, bookings, complaints] = await Promise.all([
    FlightSchedule.find().lean(),
    BookingOrder.find().lean(),
    ServiceRecoveryCase.countDocuments(),
  ]);
  const total = flights.length;
  const cancelled = flights.filter((f) => f.status === 'CANCELLED').length;
  const onTime = flights.filter((f) => (f.delayMinutes ?? 0) <= 15 && f.status !== 'CANCELLED').length;
  const seatsTotal = flights.reduce((s, f) => s + f.seatsTotal, 0);
  const seatsSold = flights.reduce((s, f) => s + (f.seatsTotal - f.seatsAvailable), 0);
  const revenueINR = bookings.reduce((s, b) => s + b.baseFareINR, 0);

  res.json(
    wrapWithDataLabel(
      {
        reportDate: simTime.toISOString().slice(0, 10),
        totalFlights: total,
        onTimePct: total > 0 ? Math.round((onTime / total) * 1000) / 10 : 0,
        cancellations: cancelled,
        loadFactorPct: seatsTotal > 0 ? Math.round((seatsSold / seatsTotal) * 1000) / 10 : 0,
        totalBaseRevenueINR: revenueINR,
        avgYieldPerSeatINR: seatsSold > 0 ? Math.round(revenueINR / seatsSold) : 0,
        complaints,
      },
      { dataLabel: 'SIMULATED', source: 'occ-daily-report' }
    )
  );
});

// 8. Crew desk
occDesksRouter.get('/occ/crew-desk', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const [crew, violations] = await Promise.all([
    CrewMember.find({ active: true }).lean(),
    RosterAssignmentCheck.find({ approved: false }).sort({ checkedAt: -1 }).limit(20).lean(),
  ]);
  res.json(
    wrapWithDataLabel(
      {
        totalActiveCrew: crew.length,
        standbyCaptains: crew.filter((c) => c.role === 'CAPTAIN').length,
        standbyFirstOfficers: crew.filter((c) => c.role === 'FIRST_OFFICER').length,
        standbyCabinCrew: crew.filter((c) => c.role === 'CABIN_CREW').length,
        violations,
      },
      { dataLabel: 'SIMULATED', source: 'occ-crew-desk' }
    )
  );
});

// 9. Ground handling & catering desk
occDesksRouter.get('/occ/ground-catering', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const upcoming = await FlightSchedule.find({ status: { $in: ['SCHEDULED', 'CHECK_IN', 'BOARDING', 'TURNAROUND'] } })
    .sort({ departureUtc: 1 })
    .limit(12)
    .lean();
  const turns = upcoming.map((f) => ({
    flightNumber: f.flightNumber,
    originIata: f.originIata,
    status: f.status,
    turnaroundMinutesTarget: 45,
    equipmentAssigned: ['GPU', 'Baggage Belt', 'Fuel Truck', 'Catering Hi-Lift'],
    mealsOrdered: f.seatsTotal - f.seatsAvailable,
  }));
  res.json(wrapWithDataLabel({ turns }, { dataLabel: 'SIMULATED', source: 'occ-ground-catering' }));
});

// 10. Fuel desk (includes tankering note where fuel is cheaper)
occDesksRouter.get('/occ/fuel-desk', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const cheapest = [...FUEL_PRICES_INR_PER_LITER].sort((a, b) => a.priceINR - b.priceINR)[0];
  res.json(
    wrapWithDataLabel(
      {
        prices: FUEL_PRICES_INR_PER_LITER,
        tankeringRecommendation: `Tanker extra discretionary fuel at ${cheapest.airportIata} (${cheapest.supplier}, ₹${cheapest.priceINR}/L — lowest in network).`,
      },
      { dataLabel: 'ESTIMATED', source: 'occ-fuel-desk' }
    )
  );
});

// 11. Hotel & taxi desk
occDesksRouter.get('/occ/hotel-taxi', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  res.json(wrapWithDataLabel({ hotels: HOTEL_ALLOCATIONS, sharedBusActiveOrders: 4, taxiActiveOrders: 9 }, { dataLabel: 'ESTIMATED', source: 'occ-hotel-taxi' }));
});

// 12. Customer disruption center
occDesksRouter.get('/occ/disruptions', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const [cases, delayedFlights] = await Promise.all([
    ServiceRecoveryCase.find().sort({ createdAt: -1 }).limit(20).lean(),
    FlightSchedule.find({ $or: [{ delayMinutes: { $gt: 0 } }, { status: 'CANCELLED' }] }).limit(20).lean(),
  ]);
  res.json(
    wrapWithDataLabel(
      {
        openCases: cases.filter((c) => c.status !== 'RESOLVED').length,
        cases,
        disruptedFlights: delayedFlights.map((f) => ({
          flightNumber: f.flightNumber,
          route: `${f.originIata}-${f.destinationIata}`,
          status: f.status,
          delayMinutes: f.delayMinutes ?? 0,
          delayReason: f.delayReason,
        })),
      },
      { dataLabel: 'MANUAL', source: 'occ-disruptions' }
    )
  );
});
