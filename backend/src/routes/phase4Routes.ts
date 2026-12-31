import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { BookingOrder, FlightSchedule, ServiceRecoveryCase } from '../models/Commercial';
import { AircraftTail } from '../models/Airworthiness';
import { SimulationClock } from '../models/SimulationClock';
import { requireAuth, requireRoles, type AuthedRequest } from '../core/rbac';
import { idempotencyMiddleware } from '../core/idempotency';
import { wrapWithDataLabel } from '../core/dataEnvelope';
import { postJournalEntry } from '../core/doubleEntryEngine';
import { recordAuditEvent } from '../core/auditEngine';
import { computeRotationParams, deriveReturnFlightNumber } from '../core/workflowEngine';
import {
  buildCabinFareBuckets,
  buildCabinFaresMap,
  normalizeCabinParam,
  resolveCabinFare,
} from '../core/cabinPricing';
import {
  airportLocalDate,
  buildConnections,
  connectionLayoverMinutes,
  type ScheduleLeg,
} from '../core/connectionSearch';

export const phase4Router = Router();

function generatePnr(): string {
  return 'BH' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

// MD-only flight schedule creation (instantly appears on Customer Website)
phase4Router.post('/flights', requireAuth, requireRoles('MD', 'STATION_MANAGER'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    flightNumber: z.string().min(3).max(10),
    originIata: z.string().length(3),
    destinationIata: z.string().length(3),
    departureUtc: z.string().datetime(),
    arrivalUtc: z.string().datetime(),
    aircraftRegistration: z.string().min(3),
    aircraftModel: z.string().min(3),
    seatsTotal: z.number().int().min(10).max(500),
    baseFareINR: z.number().positive(),
    premiumEconomyFareINR: z.number().positive().optional(),
    businessFareINR: z.number().positive().optional(),
    gstRatePct: z.number().min(0).max(28).default(5),
    createReturnLeg: z.boolean().optional().default(false),
  }).superRefine((flight, context) => {
    if (flight.originIata.toUpperCase() === flight.destinationIata.toUpperCase()) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['destinationIata'], message: 'Origin and destination must differ.' });
    }
    const departure = new Date(flight.departureUtc).getTime();
    const arrival = new Date(flight.arrivalUtc).getTime();
    if (departure <= Date.now()) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['departureUtc'], message: 'A new flight must depart in the future.' });
    }
    if (arrival - departure < 30 * 60_000 || arrival - departure > 24 * 60 * 60_000) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['arrivalUtc'], message: 'Flight duration must be between 30 minutes and 24 hours.' });
    }
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid flight schedule details.', details: parsed.error.flatten() });
    return;
  }

  // Enforce real fleet consistency: cannot publish flights without a READY, airworthy aircraft
  const reqReg = parsed.data.aircraftRegistration.toUpperCase();
  const tail = await AircraftTail.findOne({ registration: reqReg }).lean();
  if (!tail) {
    res.status(409).json({
      error: `Cannot publish flight: aircraft ${reqReg} is not in your fleet. Click "Start Airline" or approve a lease/purchase first.`,
    });
    return;
  }
  if (tail.operationalStatus !== 'READY') {
    res.status(409).json({
      error: `Cannot publish flight: aircraft ${reqReg} status is ${tail.operationalStatus} (must be READY).`,
    });
    return;
  }
  if (tail.defects.some((d) => !d.resolved && d.severity === 'NO_GO')) {
    res.status(409).json({
      error: `Cannot publish flight: aircraft ${reqReg} has open NO_GO defect(s).`,
    });
    return;
  }

  const { createReturnLeg, premiumEconomyFareINR, businessFareINR, ...flightData } = parsed.data;
  const fareBuckets = buildCabinFareBuckets(flightData.baseFareINR, flightData.seatsTotal, {
    premiumEconomyFareINR,
    businessFareINR,
  });
  const flight = await FlightSchedule.create({
    ...flightData,
    flightNumber: flightData.flightNumber.toUpperCase(),
    originIata: flightData.originIata.toUpperCase(),
    destinationIata: flightData.destinationIata.toUpperCase(),
    aircraftRegistration: flightData.aircraftRegistration.toUpperCase(),
    departureUtc: new Date(flightData.departureUtc),
    arrivalUtc: new Date(flightData.arrivalUtc),
    seatsAvailable: flightData.seatsTotal,
    fareBuckets,
    status: 'SCHEDULED',
    dataLabel: 'MANUAL',
  });

  let returnFlight = null;
  if (createReturnLeg) {
    const durationHrs = (flight.arrivalUtc.getTime() - flight.departureUtc.getTime()) / 3_600_000;
    const { turnaroundHrs } = computeRotationParams(durationHrs);
    const retDep = new Date(flight.arrivalUtc.getTime() + turnaroundHrs * 3_600_000);
    const retArr = new Date(retDep.getTime() + durationHrs * 3_600_000);
    const retNumber = deriveReturnFlightNumber(flight.flightNumber);
    returnFlight = await FlightSchedule.findOneAndUpdate(
      { flightNumber: retNumber, departureUtc: retDep },
      {
        $setOnInsert: {
          flightNumber: retNumber,
          originIata: flight.destinationIata,
          destinationIata: flight.originIata,
          departureUtc: retDep,
          arrivalUtc: retArr,
          aircraftRegistration: flight.aircraftRegistration,
          aircraftModel: flight.aircraftModel,
          seatsTotal: flight.seatsTotal,
          seatsAvailable: flight.seatsTotal,
          baseFareINR: flight.baseFareINR,
          gstRatePct: flight.gstRatePct,
          fareBuckets,
          status: 'SCHEDULED',
          dataLabel: 'MANUAL',
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
  }

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'FLIGHT_SCHEDULE',
    action: 'FLIGHT_PUBLISHED',
    entityType: 'FlightSchedule',
    entityId: flight.flightNumber,
    reason: returnFlight
      ? `Published ${flight.originIata}->${flight.destinationIata} + return ${returnFlight.flightNumber} ${returnFlight.originIata}->${returnFlight.destinationIata} (${flight.seatsTotal} seats).`
      : `Published ${flight.originIata}->${flight.destinationIata} (${flight.seatsTotal} seats).`,
    outcome: 'SUCCESS',
    dataLabel: 'MANUAL',
  });
  res
    .status(201)
    .json(
      wrapWithDataLabel(
        returnFlight ? { ...flight.toObject(), returnFlight } : flight,
        { dataLabel: 'MANUAL', source: 'flight-schedule-inventory' }
      )
    );
});

// =========================================================================
// PUBLIC FLIGHT SEARCH (Direct + Real 1-Stop Hub Connections — zero invented flights)
// =========================================================================
phase4Router.get('/public/flights/search', async (req, res) => {
  const origin = typeof req.query.origin === 'string' ? req.query.origin.toUpperCase().trim() : '';
  const destination = typeof req.query.destination === 'string' ? req.query.destination.toUpperCase().trim() : '';
  const requestedDate = typeof req.query.date === 'string' ? req.query.date : '';
  const parsedDate = requestedDate ? new Date(`${requestedDate}T00:00:00.000Z`) : null;
  const validDate =
    parsedDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) &&
    !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === requestedDate;
  if (req.query.date !== undefined && !validDate) {
    res.status(400).json({ error: 'Travel date must be a valid YYYY-MM-DD date.' });
    return;
  }
  const travelDate = validDate ? requestedDate : '';

  const sellableFilter: Record<string, unknown> = {
    status: { $in: ['SCHEDULED', 'DELAYED'] },
    seatsAvailable: { $gt: 0 },
    departureUtc: { $gt: new Date() },
  };

  const bookableOnly = req.query.bookableOnly === '1' || req.query.bookableOnly === 'true';
  const requestedCabin = normalizeCabinParam(req.query.cabin);

  // Single MongoDB round-trip for city-pair search (serves both direct + 1-stop hub connections — 2x faster!)
  let flights;
  let inventory;
  if (origin || destination) {
    inventory = await FlightSchedule.find(sellableFilter).sort({ departureUtc: 1 }).lean();
    flights = inventory.filter(
      (f) =>
        (!origin || f.originIata === origin) &&
        (!destination || f.destinationIata === destination)
    );
  } else if (bookableOnly) {
    flights = await FlightSchedule.find(sellableFilter).sort({ departureUtc: 1 }).limit(1000).lean();
    inventory = flights;
  } else {
    flights = await FlightSchedule.find({
      status: { $ne: 'CANCELLED' },
      departureUtc: { $gte: new Date(Date.now() - 24 * 3_600_000), $lte: new Date(Date.now() + 90 * 86_400_000) },
    })
      .sort({ departureUtc: 1 })
      .limit(300)
      .lean();
    inventory = flights;
  }

  const price = (f: (typeof flights)[number]) => {
    const cabinFares = buildCabinFaresMap(f);
    const selected = cabinFares[requestedCabin];
    return {
      ...f,
      baseFareINR: selected.baseFareINR,
      gstRatePct: selected.gstRatePct,
      taxINR: selected.taxINR,
      totalPriceWithTaxesINR: selected.totalPriceWithTaxesINR,
      cabinClass: requestedCabin,
      cabinFares,
    };
  };

  let payload = flights.map(price);
  if (origin && destination && travelDate) {
    payload = payload.filter((f) => airportLocalDate(new Date(f.departureUtc), f.originIata) === travelDate);
  }

  let connections: ReturnType<typeof buildConnections> = [];
  if (origin && destination && origin !== destination) {
    connections = buildConnections(origin, destination, inventory as ScheduleLeg[], travelDate || undefined, requestedCabin);
  }

  const offers = [
    ...payload.map((f) => ({
      offerId: f.flightNumber,
      kind: 'NONSTOP' as const,
      stops: 0,
      viaHub: null as string | null,
      layoverMinutes: 0,
      elapsedMinutes: Math.round((new Date(f.arrivalUtc).getTime() - new Date(f.departureUtc).getTime()) / 60_000),
      seatsAvailable: f.seatsAvailable,
      baseFareINR: f.baseFareINR,
      taxINR: f.taxINR,
      totalPriceWithTaxesINR: f.totalPriceWithTaxesINR,
      cabinClass: requestedCabin,
      cabinFares: f.cabinFares,
      legs: [f],
    })),
    ...connections.map((c) => ({
      offerId: c.connectionId,
      kind: 'CONNECTING' as const,
      stops: 1,
      viaHub: c.viaHub,
      layoverMinutes: c.layoverMinutes,
      elapsedMinutes: c.elapsedMinutes,
      seatsAvailable: c.seatsAvailable,
      baseFareINR: c.baseFareINR,
      taxINR: c.taxINR,
      totalPriceWithTaxesINR: c.totalPriceWithTaxesINR,
      cabinClass: requestedCabin,
      cabinFares: c.cabinFares,
      legs: c.legs,
    })),
  ].sort((a, b) => a.stops - b.stops || a.elapsedMinutes - b.elapsedMinutes || a.totalPriceWithTaxesINR - b.totalPriceWithTaxesINR);

  const routeMap = new Map<
    string,
    {
      originIata: string;
      destinationIata: string;
      flightNumber: string;
      aircraftModel: string;
      firstDepartureUtc: string;
      lastDepartureUtc: string;
      flightCount: number;
      totalSeatsAvailable: number;
      minTotalPriceWithTaxesINR: number;
    }
  >();
  for (const f of payload) {
    if (!['SCHEDULED', 'DELAYED'].includes(f.status) || f.seatsAvailable <= 0) continue;
    if (new Date(f.departureUtc).getTime() <= Date.now()) continue;
    const key = `${f.originIata}-${f.destinationIata}`;
    const existing = routeMap.get(key);
    const depIso = new Date(f.departureUtc).toISOString();
    if (!existing) {
      routeMap.set(key, {
        originIata: f.originIata,
        destinationIata: f.destinationIata,
        flightNumber: f.flightNumber,
        aircraftModel: f.aircraftModel,
        firstDepartureUtc: depIso,
        lastDepartureUtc: depIso,
        flightCount: 1,
        totalSeatsAvailable: f.seatsAvailable,
        minTotalPriceWithTaxesINR: f.totalPriceWithTaxesINR,
      });
    } else {
      existing.flightCount += 1;
      existing.totalSeatsAvailable += f.seatsAvailable;
      if (depIso < existing.firstDepartureUtc) {
        existing.firstDepartureUtc = depIso;
        existing.flightNumber = f.flightNumber;
        existing.aircraftModel = f.aircraftModel;
      }
      if (depIso > existing.lastDepartureUtc) existing.lastDepartureUtc = depIso;
      if (f.totalPriceWithTaxesINR < existing.minTotalPriceWithTaxesINR) {
        existing.minTotalPriceWithTaxesINR = f.totalPriceWithTaxesINR;
      }
    }
  }
  const liveRoutes = [...routeMap.values()].sort((a, b) => a.firstDepartureUtc.localeCompare(b.firstDepartureUtc));

  const noResults = offers.length === 0;
  res.json(
    wrapWithDataLabel(
      {
        flights: payload,
        connections,
        offers,
        liveRoutes,
        message: noResults ? 'No flights are available for that search.' : undefined,
      },
      { dataLabel: 'SIMULATED', source: 'flight-schedule-inventory' }
    )
  );
});

// =========================================================================
// ATOMIC SEAT BOOKING + IDEMPOTENCY (Prompt 4.1 & 4.6 Concurrency Test)
// =========================================================================
phase4Router.post(
  '/bookings',
  requireAuth,
  idempotencyMiddleware({ required: true }),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      flightScheduleId: z.string().min(12).optional(),
      flightScheduleIds: z.array(z.string().min(12)).min(1).max(2).optional(),
      cabinClass: z.enum(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS']).default('ECONOMY'),
      customerEmail: z.string().email(),
      passengers: z
        .array(
          z.object({
            fullName: z.string().min(2),
            dateOfBirth: z.string().datetime().optional(),
            specialAssistance: z.array(z.string()).default([]),
            seatNumber: z.string().max(6).optional(),
          })
        )
        .min(1),
      hotelBackupRequired: z.boolean().optional(),
      hotelBackupDisclosed: z.boolean().optional(),
      hotelBackupName: z.string().optional(),
    }).refine(
      (data) => Boolean(data.flightScheduleId) !== Boolean(data.flightScheduleIds?.length),
      { message: 'Provide either flightScheduleId or flightScheduleIds.', path: ['flightScheduleIds'] }
    );
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid booking request.', details: parsed.error.flatten() });
      return;
    }

    if (parsed.data.hotelBackupRequired && !parsed.data.hotelBackupDisclosed) {
      res.status(409).json({
        error: 'Primary hotel is unavailable. Backup hotel must be clearly disclosed before booking.',
      });
      return;
    }

    const seatCount = parsed.data.passengers.length;
    const scheduleIds = parsed.data.flightScheduleIds ?? [parsed.data.flightScheduleId!];
    if (new Set(scheduleIds).size !== scheduleIds.length) {
      res.status(400).json({ error: 'An itinerary cannot contain the same flight more than once.' });
      return;
    }

    const scheduledFlights = await FlightSchedule.find({ _id: { $in: scheduleIds } }).lean();
    const flightsById = new Map(scheduledFlights.map((flight) => [String(flight._id), flight]));
    const itinerary = scheduleIds.map((id) => flightsById.get(id));
    if (itinerary.some((flight) => !flight)) {
      res.status(404).json({ error: 'One or more selected flights are no longer available.' });
      return;
    }
    const legs = itinerary as NonNullable<(typeof itinerary)[number]>[];
    const now = Date.now();
    if (
      legs.some(
        (leg) =>
          !['SCHEDULED', 'DELAYED'].includes(leg.status) ||
          leg.departureUtc.getTime() <= now
      )
    ) {
      res.status(409).json({ error: 'One or more selected flights are no longer open for booking.' });
      return;
    }
    if (
      legs.length === 2 &&
      connectionLayoverMinutes(legs[0], legs[1]) === null
    ) {
      res.status(409).json({
        error: 'These flights do not form a valid connection. Please choose an itinerary with a legal transfer time.',
      });
      return;
    }

    // Reserve every coupon atomically; release earlier seats if a later leg cannot be held.
    const reservedIds: typeof legs[number]['_id'][] = [];
    const reservedLegs = [];
    for (const leg of legs) {
      const reserved = await FlightSchedule.findOneAndUpdate(
        {
          _id: leg._id,
          status: { $in: ['SCHEDULED', 'DELAYED'] },
          departureUtc: { $gt: new Date() },
          seatsAvailable: { $gte: seatCount },
        },
        { $inc: { seatsAvailable: -seatCount } },
        { returnDocument: 'after' }
      );
      if (!reserved) {
        await Promise.all(
          reservedIds.map((id) => FlightSchedule.findByIdAndUpdate(id, { $inc: { seatsAvailable: seatCount } }))
        );
        res.status(409).json({
          error: 'Not enough seats are available on every flight in this itinerary. Please choose another flight.',
        });
        return;
      }
      reservedIds.push(reserved._id);
      reservedLegs.push(reserved);
    }

    const cabinClass = parsed.data.cabinClass;
    const legQuotes = reservedLegs.map((leg) => resolveCabinFare(leg, cabinClass));
    const baseFareINR = legQuotes.reduce((sum, q) => sum + q.baseFareINR * seatCount, 0);
    const taxINR = legQuotes.reduce((sum, q) => sum + q.taxINR * seatCount, 0);
    const totalINR = baseFareINR + taxINR;
    let booking;
    try {
      booking = await BookingOrder.create({
        pnr: generatePnr(),
        flightScheduleId: reservedLegs[0]._id,
        flightScheduleIds: reservedLegs.map((leg) => leg._id),
        segments: reservedLegs.map((leg) => ({
          flightScheduleId: leg._id,
          flightNumber: leg.flightNumber,
          originIata: leg.originIata,
          destinationIata: leg.destinationIata,
          departureUtc: leg.departureUtc,
          arrivalUtc: leg.arrivalUtc,
        })),
        flightNumber: reservedLegs.map((leg) => leg.flightNumber).join(' / '),
        originIata: reservedLegs[0].originIata,
        destinationIata: reservedLegs[reservedLegs.length - 1].destinationIata,
        customerUserId: req.user!.userId,
        customerEmail: parsed.data.customerEmail,
        passengers: parsed.data.passengers.map((p) => ({
          ...p,
          dateOfBirth: p.dateOfBirth ? new Date(p.dateOfBirth) : undefined,
        })),
        seatCount,
        cabinClass,
        baseFareINR,
        taxINR,
        totalINR,
        paymentStatus: 'PENDING',
        ticketStatus: 'UNISSUED',
        hotelBackupDisclosed: parsed.data.hotelBackupDisclosed ?? false,
        hotelBackupName: parsed.data.hotelBackupName,
        dataLabel: 'SIMULATED',
      });
    } catch (error) {
      await Promise.all(
        reservedIds.map((id) => FlightSchedule.findByIdAndUpdate(id, { $inc: { seatsAvailable: seatCount } }))
      );
      throw error;
    }

    res.status(201).json(wrapWithDataLabel(booking, { dataLabel: 'SIMULATED', source: 'booking-orders' }));
  }
);

// =========================================================================
// 3.8 REVENUE ACCOUNTING: PAYMENT -> DEFERRED -> FLOWN -> CANCEL/REFUND
// =========================================================================
phase4Router.post(
  '/bookings/:pnr/pay',
  requireAuth,
  idempotencyMiddleware({ required: true }),
  async (req: AuthedRequest, res) => {
    const schema = z.object({ simulateOutcome: z.enum(['SUCCESS', 'FAILED', 'TIMEOUT']).default('SUCCESS') });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment payload.' });
      return;
    }

    const booking = await BookingOrder.findOne({ pnr: String(req.params.pnr).toUpperCase() });
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    if (booking.paymentStatus === 'CAPTURED') {
      res.status(200).json(wrapWithDataLabel(booking, { dataLabel: 'SIMULATED', source: 'booking-orders' }));
      return;
    }
    if (parsed.data.simulateOutcome !== 'SUCCESS') {
      booking.paymentStatus = 'FAILED';
      await booking.save();
      res.status(402).json({
        error: `Payment ${parsed.data.simulateOutcome.toLowerCase()}. Please retry safely with the same booking reference.`,
        booking,
      });
      return;
    }

    const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
    const je = await postJournalEntry({
      simDate: clock?.simTime ?? new Date(),
      description: `Ticket payment captured for PNR ${booking.pnr} (deferred until flown)`,
      sourceModule: 'REVENUE_ACCOUNTING',
      referenceType: 'BOOKING',
      referenceId: booking.pnr,
      postedByUserId: req.user!.userId,
      postedByRole: req.user!.role,
      postedByName: req.user!.fullName,
      dataLabel: 'SIMULATED',
      lines: [
        { accountCode: '1010', debitINR: booking.totalINR, creditINR: 0, memo: 'Cash received from payment gateway' },
        { accountCode: '2100', debitINR: 0, creditINR: booking.baseFareINR, memo: 'Deferred / unearned ticket revenue' },
        { accountCode: '2200', debitINR: 0, creditINR: booking.taxINR, memo: 'GST payable on ticket' },
      ],
    });

    booking.paymentStatus = 'CAPTURED';
    booking.ticketStatus = 'ISSUED';
    booking.paymentLedgerEntryNumber = je.entryNumber;
    await booking.save();

    res.json(wrapWithDataLabel(booking, { dataLabel: 'SIMULATED', source: 'booking-orders' }));
  }
);

phase4Router.post('/bookings/:pnr/mark-flown', requireAuth, requireRoles('MD', 'FINANCE', 'STATION_MANAGER'), async (req: AuthedRequest, res) => {
  const booking = await BookingOrder.findOne({ pnr: String(req.params.pnr).toUpperCase() });
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (booking.ticketStatus !== 'ISSUED' || booking.paymentStatus !== 'CAPTURED') {
    res.status(409).json({ error: 'Only paid and issued tickets can be recognized as flown revenue.' });
    return;
  }

  const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
  const je = await postJournalEntry({
    simDate: clock?.simTime ?? new Date(),
    description: `Revenue recognized on flown coupon for PNR ${booking.pnr}`,
    sourceModule: 'REVENUE_ACCOUNTING',
    referenceType: 'FLOWN_COUPON',
    referenceId: booking.pnr,
    postedByUserId: req.user!.userId,
    postedByRole: req.user!.role,
    postedByName: req.user!.fullName,
    dataLabel: 'SIMULATED',
    lines: [
      { accountCode: '2100', debitINR: booking.baseFareINR, creditINR: 0, memo: 'Release deferred ticket revenue' },
      { accountCode: '4010', debitINR: 0, creditINR: booking.baseFareINR, memo: 'Recognize flown passenger revenue' },
    ],
  });

  booking.ticketStatus = 'FLOWN';
  booking.flownLedgerEntryNumber = je.entryNumber;
  await booking.save();
  res.json(wrapWithDataLabel(booking, { dataLabel: 'SIMULATED', source: 'booking-orders' }));
});

phase4Router.post(
  '/bookings/:pnr/cancel',
  requireAuth,
  idempotencyMiddleware({ required: true }),
  async (req: AuthedRequest, res) => {
    const booking = await BookingOrder.findOne({ pnr: String(req.params.pnr).toUpperCase() });
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    if (booking.ticketStatus === 'CANCELLED' || booking.ticketStatus === 'FLOWN') {
      res.status(409).json({ error: `Cannot cancel booking in status ${booking.ticketStatus}.` });
      return;
    }

    // Restore seat inventory atomically.
    const scheduleIds = booking.flightScheduleIds?.length
      ? booking.flightScheduleIds
      : [booking.flightScheduleId];
    await Promise.all(
      scheduleIds.map((id) =>
        FlightSchedule.findByIdAndUpdate(id, { $inc: { seatsAvailable: booking.seatCount } })
      )
    );

    if (booking.paymentStatus === 'CAPTURED') {
      const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
      const je = await postJournalEntry({
        simDate: clock?.simTime ?? new Date(),
        description: `Refund liability recorded for cancelled PNR ${booking.pnr}`,
        sourceModule: 'REVENUE_ACCOUNTING',
        referenceType: 'CANCELLATION_REFUND',
        referenceId: booking.pnr,
        postedByUserId: req.user!.userId,
        postedByRole: req.user!.role,
        postedByName: req.user!.fullName,
        dataLabel: 'SIMULATED',
        lines: [
          { accountCode: '2100', debitINR: booking.baseFareINR, creditINR: 0, memo: 'Reverse deferred ticket revenue' },
          { accountCode: '2200', debitINR: booking.taxINR, creditINR: 0, memo: 'Reverse GST payable' },
          { accountCode: '2300', debitINR: 0, creditINR: booking.totalINR, memo: 'Record passenger refund liability' },
        ],
      });
      booking.cancelLedgerEntryNumber = je.entryNumber;
      booking.paymentStatus = 'REFUND_PENDING';
      booking.refundAmountINR = booking.totalINR;
    }

    booking.ticketStatus = 'CANCELLED';
    await booking.save();

    await recordAuditEvent({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      module: 'BOOKINGS',
      action: 'BOOKING_CANCELLED',
      entityType: 'BookingOrder',
      entityId: booking.pnr,
      reason: `Cancelled PNR and restored ${booking.seatCount} seat(s) to inventory.`,
      outcome: 'SUCCESS',
      dataLabel: 'SIMULATED',
    });

    res.json(wrapWithDataLabel(booking, { dataLabel: 'SIMULATED', source: 'booking-orders' }));
  }
);

// =========================================================================
// 3.12 SPECIAL ASSISTANCE, COMPLAINTS & LOST BAGGAGE
// =========================================================================
phase4Router.post('/service-recovery', requireAuth, async (req, res) => {
  const schema = z.object({
    caseCode: z.string().min(3),
    pnr: z.string().optional(),
    caseType: z.enum(['SPECIAL_ASSISTANCE', 'COMPLAINT', 'LOST_BAGGAGE', 'SERVICE_RECOVERY']),
    category: z.string().min(2),
    severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
    description: z.string().min(5),
    responseDeadlineHours: z.number().positive().default(24),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid service recovery payload.', details: parsed.error.flatten() });
    return;
  }

  const doc = await ServiceRecoveryCase.create({
    ...parsed.data,
    caseCode: parsed.data.caseCode.toUpperCase(),
    responseDeadline: new Date(Date.now() + parsed.data.responseDeadlineHours * 3_600_000),
    dataLabel: 'MANUAL',
  });
  res.status(201).json(wrapWithDataLabel(doc, { dataLabel: 'MANUAL', source: 'service-recovery' }));
});

phase4Router.get('/service-recovery', requireAuth, requireRoles('MD', 'STATION_MANAGER', 'SAFETY', 'FINANCE'), async (_req, res) => {
  const list = await ServiceRecoveryCase.find().sort({ createdAt: -1 }).lean();
  res.json(wrapWithDataLabel(list, { dataLabel: 'MANUAL', source: 'service-recovery' }));
});
