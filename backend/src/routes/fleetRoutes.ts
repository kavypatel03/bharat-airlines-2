import { Router } from 'express';
import { z } from 'zod';
import { AircraftTail } from '../models/Airworthiness';
import { FlightSchedule } from '../models/Commercial';
import { TrafficRight } from '../models/TrafficRight';
import { SimulationClock } from '../models/SimulationClock';
import { requireAuth, requireRoles } from '../core/rbac';
import { wrapWithDataLabel } from '../core/dataEnvelope';
import {
  AIRPORTS,
  computeLivePosition,
  getPhotoForModel,
  propagateAircraftDelay,
} from '../core/flightLifecycle';

export const fleetRouter = Router();

async function getSimTime(): Promise<Date> {
  const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).select('simTime').lean();
  return clock?.simTime ? new Date(clock.simTime) : new Date();
}

fleetRouter.get('/fleet/aircraft', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const [simTime, tails, allFlights] = await Promise.all([
    getSimTime(),
    AircraftTail.find().sort({ registration: 1 }).lean(),
    FlightSchedule.find({ status: { $ne: 'CANCELLED' } })
      .sort({ departureUtc: 1 })
      .lean(),
  ]);

  const flightsByReg = new Map<string, typeof allFlights>();
  for (const f of allFlights) {
    const list = flightsByReg.get(f.aircraftRegistration) ?? [];
    list.push(f);
    flightsByReg.set(f.aircraftRegistration, list);
  }

  const items = tails.map((tail) => {
    const flights = flightsByReg.get(tail.registration) ?? [];
    const activeFlight = flights.find((f) => {
      const pos = computeLivePosition(f, simTime);
      return pos.isAirborne || pos.status === 'BOARDING' || pos.status === 'CHECK_IN' || pos.status === 'TURNAROUND';
    });
    const nextFlight = flights.find((f) => new Date(f.estimatedDepartureUtc ?? f.departureUtc) > simTime);
    const focusFlight = activeFlight ?? nextFlight ?? null;
    const position = focusFlight ? computeLivePosition(focusFlight, simTime) : null;
    const photo = getPhotoForModel(tail.modelCode);

    return {
      registration: tail.registration,
      modelCode: tail.modelCode,
      ownership: tail.ownership,
      operationalStatus: tail.operationalStatus,
      baseAirportIata: tail.baseAirportIata,
      photoUrl: photo.path,
      photoCredit: photo.credit,
      totalFlightHours: tail.totalFlightHours,
      totalCycles: tail.totalCycles,
      ageYears: tail.ageYears,
      openNoGoDefects: tail.defects.filter((d) => !d.resolved && d.severity === 'NO_GO').length,
      monthlyLeaseINR: tail.monthlyLeaseINR,
      purchasePriceINR: tail.purchasePriceINR,
      currentFlight: activeFlight
        ? {
            flightNumber: activeFlight.flightNumber,
            originIata: activeFlight.originIata,
            destinationIata: activeFlight.destinationIata,
            status: position?.status ?? activeFlight.status,
            minutesToLanding: position?.minutesToLanding ?? 0,
            delayMinutes: activeFlight.delayMinutes ?? 0,
          }
        : null,
      nextDeparture: nextFlight
        ? {
            flightNumber: nextFlight.flightNumber,
            originIata: nextFlight.originIata,
            destinationIata: nextFlight.destinationIata,
            etd: (nextFlight.estimatedDepartureUtc ?? nextFlight.departureUtc).toISOString(),
          }
        : null,
      position,
    };
  });

  res.json(wrapWithDataLabel({ simTime: simTime.toISOString(), aircraft: items }, { dataLabel: 'SIMULATED', source: 'fleet-lifecycle' }));
});

fleetRouter.get('/fleet/aircraft/:reg', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (req, res) => {
  const simTime = await getSimTime();
  const reg = String(req.params.reg).toUpperCase();
  const tail = await AircraftTail.findOne({ registration: reg }).lean();
  if (!tail) {
    res.status(404).json({ error: `Aircraft ${reg} not found.` });
    return;
  }

  const horizon = new Date(simTime.getTime() + 14 * 86_400_000);
  const allFlights = await FlightSchedule.find({ aircraftRegistration: reg })
    .sort({ departureUtc: 1 })
    .lean();

  const pastFlights = allFlights.filter((f) => new Date(f.arrivalUtc) < simTime).slice(-20);
  const upcomingFlights = allFlights.filter(
    (f) => new Date(f.arrivalUtc) >= simTime && new Date(f.departureUtc) <= horizon
  );
  const photo = getPhotoForModel(tail.modelCode);

  res.json(
    wrapWithDataLabel(
      {
        aircraft: { ...tail, photoUrl: photo.path, photoCredit: photo.credit },
        pastFlights,
        upcomingFlights,
        simTime: simTime.toISOString(),
      },
      { dataLabel: 'SIMULATED', source: 'fleet-lifecycle' }
    )
  );
});

fleetRouter.get('/flights/live', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const simTime = await getSimTime();
  const flights = await FlightSchedule.find({ status: { $ne: 'CANCELLED' } })
    .sort({ departureUtc: 1 })
    .limit(100)
    .lean();

  const live = flights
    .map((f) => {
      const pos = computeLivePosition(f, simTime);
      const origin = AIRPORTS[f.originIata] ?? AIRPORTS.DEL;
      const dest = AIRPORTS[f.destinationIata] ?? AIRPORTS.DXB;
      return {
        flightNumber: f.flightNumber,
        aircraftRegistration: f.aircraftRegistration,
        aircraftModel: f.aircraftModel,
        originIata: f.originIata,
        destinationIata: f.destinationIata,
        originCoord: [origin.lat, origin.lon],
        destCoord: [dest.lat, dest.lon],
        delayMinutes: f.delayMinutes ?? 0,
        delayReason: f.delayReason,
        delayedByFlightNumber: f.delayedByFlightNumber,
        ...pos,
      };
    })
    .filter((f) => f.status !== 'ARRIVED');

  res.json(wrapWithDataLabel({ simTime: simTime.toISOString(), flights: live }, { dataLabel: 'SIMULATED', source: 'live-tracking' }));
});

fleetRouter.post('/flights/:flightNumber/delay', requireAuth, requireRoles('MD', 'SAFETY'), async (req, res) => {
  const schema = z.object({
    aircraftRegistration: z.string().min(2),
    addMinutes: z.number().int().min(1).max(720),
    reason: z.string().min(3),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide aircraftRegistration, addMinutes (1-720), and reason.' });
    return;
  }

  const chain = await propagateAircraftDelay({
    aircraftRegistration: parsed.data.aircraftRegistration,
    flightNumber: String(req.params.flightNumber),
    addMinutes: parsed.data.addMinutes,
    reason: parsed.data.reason,
  });

  if (chain.length === 0) {
    res.status(404).json({ error: 'Flight not found for delay propagation.' });
    return;
  }

  res.json(wrapWithDataLabel({ chain }, { dataLabel: 'MANUAL', source: 'delay-propagation' }));
});

fleetRouter.get('/routes/status', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const scheduled = await FlightSchedule.find({ status: { $ne: 'CANCELLED' } })
    .select('originIata destinationIata aircraftRegistration flightNumber')
    .lean();

  const activeMap = new Map<string, { routeCode: string; originIata: string; destinationIata: string; flights: number; registrations: string[] }>();
  for (const s of scheduled) {
    const code = `${s.originIata}-${s.destinationIata}`;
    const existing = activeMap.get(code) ?? {
      routeCode: code,
      originIata: s.originIata,
      destinationIata: s.destinationIata,
      flights: 0,
      registrations: [],
    };
    existing.flights += 1;
    if (!existing.registrations.includes(s.aircraftRegistration)) {
      existing.registrations.push(s.aircraftRegistration);
    }
    activeMap.set(code, existing);
  }

  const rights = await TrafficRight.find().lean();
  const routeIdeas = rights
    .filter((r) => !activeMap.has(`${r.originIata}-${r.destinationIata}`))
    .map((r) => ({
      routeCode: `${r.originIata}-${r.destinationIata}`,
      originIata: r.originIata,
      destinationIata: r.destinationIata,
      status: 'IDEA' as const,
      trafficRightStatus: r.status,
      reason: 'No aircraft scheduled on this route yet.',
    }));

  res.json(
    wrapWithDataLabel(
      {
        activeRoutes: [...activeMap.values()],
        routeIdeas,
      },
      { dataLabel: 'SIMULATED', source: 'route-status' }
    )
  );
});
