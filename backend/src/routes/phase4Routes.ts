import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { BookingOrder, FlightSchedule, ServiceRecoveryCase } from '../models/Commercial';
import { SimulationClock } from '../models/SimulationClock';
import { requireAuth, requireRoles, type AuthedRequest } from '../core/rbac';
import { idempotencyMiddleware } from '../core/idempotency';
import { wrapWithDataLabel } from '../core/dataEnvelope';
import { postJournalEntry } from '../core/doubleEntryEngine';
import { recordAuditEvent } from '../core/auditEngine';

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
    gstRatePct: z.number().min(0).max(28).default(5),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid flight schedule details.', details: parsed.error.flatten() });
    return;
  }
  const flight = await FlightSchedule.create({
    ...parsed.data,
    flightNumber: parsed.data.flightNumber.toUpperCase(),
    originIata: parsed.data.originIata.toUpperCase(),
    destinationIata: parsed.data.destinationIata.toUpperCase(),
    aircraftRegistration: parsed.data.aircraftRegistration.toUpperCase(),
    departureUtc: new Date(parsed.data.departureUtc),
    arrivalUtc: new Date(parsed.data.arrivalUtc),
    seatsAvailable: parsed.data.seatsTotal,
    status: 'SCHEDULED',
    dataLabel: 'MANUAL',
  });
  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'FLIGHT_SCHEDULE',
    action: 'FLIGHT_PUBLISHED',
    entityType: 'FlightSchedule',
    entityId: flight.flightNumber,
    reason: `Published ${flight.originIata}->${flight.destinationIata} (${flight.seatsTotal} seats).`,
    outcome: 'SUCCESS',
    dataLabel: 'MANUAL',
  });
  res.status(201).json(wrapWithDataLabel(flight, { dataLabel: 'MANUAL', source: 'flight-schedule-inventory' }));
});

// =========================================================================
// PUBLIC FLIGHT SEARCH (Direct + Real 1-Stop Hub Connections — zero invented flights)
// =========================================================================
phase4Router.get('/public/flights/search', async (req, res) => {
  const origin = typeof req.query.origin === 'string' ? req.query.origin.toUpperCase().trim() : '';
  const destination = typeof req.query.destination === 'string' ? req.query.destination.toUpperCase().trim() : '';

  const filter: Record<string, unknown> = { status: { $ne: 'CANCELLED' }, seatsAvailable: { $gt: 0 } };
  if (origin) filter.originIata = origin;
  if (destination) filter.destinationIata = destination;

  const flights = await FlightSchedule.find(filter).sort({ departureUtc: 1 }).lean();
  const payload = flights.map((f) => {
    const taxINR = Math.round((f.baseFareINR * f.gstRatePct) / 100);
    return {
      ...f,
      taxINR,
      totalPriceWithTaxesINR: f.baseFareINR + taxINR,
    };
  });

  // Real 1-stop hub connection finder when origin & destination are specified
  const INDIAN_HUBS = ['DEL', 'BOM', 'BLR', 'HYD'];
  const connections: Array<{
    connectionId: string;
    viaHub: string;
    layoverMinutes: number;
    seatsAvailable: number;
    baseFareINR: number;
    taxINR: number;
    totalPriceWithTaxesINR: number;
    legs: Array<(typeof payload)[number]>;
  }> = [];

  if (origin && destination && origin !== destination) {
    const [firstLegs, secondLegs] = await Promise.all([
      FlightSchedule.find({
        originIata: origin,
        destinationIata: { $in: INDIAN_HUBS },
        status: { $ne: 'CANCELLED' },
        seatsAvailable: { $gt: 0 },
      }).lean(),
      FlightSchedule.find({
        originIata: { $in: INDIAN_HUBS },
        destinationIata: destination,
        status: { $ne: 'CANCELLED' },
        seatsAvailable: { $gt: 0 },
      }).lean(),
    ]);

    for (const l1 of firstLegs) {
      for (const l2 of secondLegs) {
        if (l1.destinationIata !== l2.originIata) continue;
        // Minimum Connection Time (MCT): 90 minutes to 36 hours (flexible across scheduled days)
        const rawGapMins = Math.round((new Date(l2.departureUtc).getTime() - new Date(l1.arrivalUtc).getTime()) / 60_000);
        if (rawGapMins < 90 || rawGapMins > 36 * 60) continue;

        const t1 = Math.round((l1.baseFareINR * l1.gstRatePct) / 100);
        const t2 = Math.round((l2.baseFareINR * l2.gstRatePct) / 100);
        const baseSum = l1.baseFareINR + l2.baseFareINR;
        const taxSum = t1 + t2;
        connections.push({
          connectionId: `${l1.flightNumber}-${l2.flightNumber}`,
          viaHub: l1.destinationIata,
          layoverMinutes: rawGapMins,
          seatsAvailable: Math.min(l1.seatsAvailable, l2.seatsAvailable),
          baseFareINR: baseSum,
          taxINR: taxSum,
          totalPriceWithTaxesINR: baseSum + taxSum,
          legs: [
            { ...l1, taxINR: t1, totalPriceWithTaxesINR: l1.baseFareINR + t1 },
            { ...l2, taxINR: t2, totalPriceWithTaxesINR: l2.baseFareINR + t2 },
          ],
        });
      }
    }
  }

  const noResults = payload.length === 0 && connections.length === 0;
  res.json(
    wrapWithDataLabel(
      {
        flights: payload,
        connections,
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
      flightScheduleId: z.string().min(12),
      customerEmail: z.string().email(),
      passengers: z
        .array(
          z.object({
            fullName: z.string().min(2),
            dateOfBirth: z.string().datetime().optional(),
            specialAssistance: z.array(z.string()).default([]),
          })
        )
        .min(1),
      hotelBackupRequired: z.boolean().optional(),
      hotelBackupDisclosed: z.boolean().optional(),
      hotelBackupName: z.string().optional(),
    });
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

    // Atomic seat decrement prevents two concurrent buyers from taking the last seat.
    const flight = await FlightSchedule.findOneAndUpdate(
      {
        _id: parsed.data.flightScheduleId,
        status: { $ne: 'CANCELLED' },
        seatsAvailable: { $gte: seatCount },
      },
      { $inc: { seatsAvailable: -seatCount } },
      { returnDocument: 'after' }
    );

    if (!flight) {
      res.status(409).json({
        error: 'Not enough seats available on this flight. Please choose another flight.',
      });
      return;
    }

    const baseFareINR = flight.baseFareINR * seatCount;
    const taxINR = Math.round((baseFareINR * flight.gstRatePct) / 100);
    const totalINR = baseFareINR + taxINR;

    const booking = await BookingOrder.create({
      pnr: generatePnr(),
      flightScheduleId: flight._id,
      flightNumber: flight.flightNumber,
      originIata: flight.originIata,
      destinationIata: flight.destinationIata,
      customerUserId: req.user!.userId,
      customerEmail: parsed.data.customerEmail,
      passengers: parsed.data.passengers.map((p) => ({
        ...p,
        dateOfBirth: p.dateOfBirth ? new Date(p.dateOfBirth) : undefined,
      })),
      seatCount,
      baseFareINR,
      taxINR,
      totalINR,
      paymentStatus: 'PENDING',
      ticketStatus: 'UNISSUED',
      hotelBackupDisclosed: parsed.data.hotelBackupDisclosed ?? false,
      hotelBackupName: parsed.data.hotelBackupName,
      dataLabel: 'SIMULATED',
    });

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
    await FlightSchedule.findByIdAndUpdate(booking.flightScheduleId, {
      $inc: { seatsAvailable: booking.seatCount },
    });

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
