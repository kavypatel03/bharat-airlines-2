import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { seedPhase4Data } from '../core/seedPhase4';
import { createApp } from '../server';
import { FlightSchedule } from '../models/Commercial';

const app = createApp();
let mdToken = '';
let custToken = '';

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await seedFoundationData();
  await seedPhase4Data();

  const mdLogin = await request(app).post('/api/v1/auth/login').send({
    email: env.mdInitialEmail,
    password: env.mdInitialPassword,
  });
  mdToken = mdLogin.body.token;

  const reg = await request(app).post('/api/v1/auth/register').send({
    email: 'buyer@example.com',
    password: 'BuyerPassword@123',
    fullName: 'Meera Shah',
  });
  custToken = reg.body.token;
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Phase 4 Commercial, Concurrency & Revenue Tests', () => {
  it('returns an empty list with no invented flights for unavailable routes', async () => {
    const res = await request(app).get('/api/v1/public/flights/search?origin=AMD&destination=JFK');
    expect(res.status).toBe(200);
    expect(res.body.data.flights).toEqual([]);
    expect(res.body.data.connections).toEqual([]);
    expect(res.body.data.message).toMatch(/No flights are available/i);
  });

  it('finds real 1-stop connecting itineraries through Indian hubs (DXB -> DEL/BOM -> SIN)', async () => {
    const res = await request(app).get('/api/v1/public/flights/search?origin=DXB&destination=SIN');
    expect(res.status).toBe(200);
    expect(res.body.data.flights).toEqual([]);
    expect(res.body.data.connections.length).toBeGreaterThanOrEqual(1);
    const viaDel = res.body.data.connections.find((c: { viaHub: string }) => c.viaHub === 'DEL');
    expect(viaDel).toBeTruthy();
    expect(viaDel.legs).toHaveLength(2);
    expect(viaDel.layoverMinutes).toBeGreaterThanOrEqual(75);
    expect(viaDel.legs[0].originIata).toBe('DXB');
    expect(viaDel.legs[1].destinationIata).toBe('SIN');
    const illegal = res.body.data.connections.find((c: { connectionId: string }) => c.connectionId.includes('BH181'));
    expect(illegal).toBeUndefined();
    expect(res.body.data.offers.some((o: { kind: string }) => o.kind === 'CONNECTING')).toBe(true);
  });

  it('sells other foreign city pairs on one ticket when a hub bank connects them', async () => {
    const day = new Date();
    const travel = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + 7))
      .toISOString()
      .slice(0, 10);
    const dxbLhr = await request(app).get(`/api/v1/public/flights/search?origin=DXB&destination=LHR&date=${travel}`);
    expect(dxbLhr.status).toBe(200);
    expect(dxbLhr.body.data.connections.some((c: { viaHub: string }) => c.viaHub === 'DEL' || c.viaHub === 'BOM')).toBe(true);

    const lhrDxb = await request(app).get(`/api/v1/public/flights/search?origin=LHR&destination=DXB&date=${travel}`);
    expect(lhrDxb.body.data.connections.length).toBeGreaterThanOrEqual(1);
    expect(lhrDxb.body.data.connections[0].layoverMinutes).toBeGreaterThanOrEqual(75);
    expect(lhrDxb.body.data.connections[0].layoverMinutes).toBeLessThanOrEqual(16 * 60);
  });

  it('creates one booking for every leg of a connection and restores all seats on cancellation', async () => {
    const now = new Date();
    const travelDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 7))
      .toISOString()
      .slice(0, 10);
    const search = await request(app).get(
      `/api/v1/public/flights/search?origin=DXB&destination=SIN&date=${travelDate}`
    );
    expect(search.status).toBe(200);
    const offer = search.body.data.offers.find(
      (candidate: { kind: string; viaHub: string; legs: Array<{ flightNumber: string }> }) =>
        candidate.kind === 'CONNECTING' &&
        candidate.viaHub === 'DEL' &&
        candidate.legs.some((leg) => leg.flightNumber === 'BH403') &&
        candidate.legs.some((leg) => leg.flightNumber === 'BH510')
    );
    expect(offer).toBeTruthy();

    const flightIds = offer.legs.map((leg: { _id: string }) => leg._id);
    const before = await FlightSchedule.find({ _id: { $in: flightIds } }).lean();
    const seatsBefore = new Map(before.map((flight) => [String(flight._id), flight.seatsAvailable]));
    const booking = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'connecting-itinerary-booking')
      .send({
        flightScheduleIds: flightIds,
        customerEmail: 'buyer@example.com',
        passengers: [{ fullName: 'Meera Shah' }],
      });

    expect(booking.status).toBe(201);
    expect(booking.body.data.originIata).toBe('DXB');
    expect(booking.body.data.destinationIata).toBe('SIN');
    expect(booking.body.data.segments).toHaveLength(2);
    expect(booking.body.data.flightNumber).toContain('BH403');
    expect(booking.body.data.flightNumber).toContain('BH510');

    const held = await FlightSchedule.find({ _id: { $in: flightIds } }).lean();
    expect(held.every((flight) => flight.seatsAvailable === seatsBefore.get(String(flight._id))! - 1)).toBe(true);

    const cancelled = await request(app)
      .post(`/api/v1/bookings/${booking.body.data.pnr}/cancel`)
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'connecting-itinerary-cancel');
    expect(cancelled.status).toBe(200);
    const restored = await FlightSchedule.find({ _id: { $in: flightIds } }).lean();
    expect(restored.every((flight) => flight.seatsAvailable === seatsBefore.get(String(flight._id)))).toBe(true);
  });

  it('rejects malformed departure dates instead of silently searching another day', async () => {
    const res = await request(app).get(
      '/api/v1/public/flights/search?origin=DXB&destination=SIN&date=2026-02-31'
    );
    expect(res.status).toBe(400);
  });

  it('rejects invalid flight schedules before publishing them', async () => {
    const departureUtc = new Date(Date.now() + 5 * 86_400_000);
    const validSchedule = {
      flightNumber: 'BH700',
      originIata: 'DXB',
      destinationIata: 'DEL',
      departureUtc: departureUtc.toISOString(),
      arrivalUtc: new Date(departureUtc.getTime() + 3 * 3_600_000).toISOString(),
      aircraftRegistration: 'VT-BHZ',
      aircraftModel: 'A320neo',
      seatsTotal: 180,
      baseFareINR: 10000,
      gstRatePct: 5,
    };

    const invalidDuration = await request(app)
      .post('/api/v1/flights')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ ...validSchedule, arrivalUtc: new Date(departureUtc.getTime() - 3_600_000).toISOString() });
    expect(invalidDuration.status).toBe(400);

    const sameAirport = await request(app)
      .post('/api/v1/flights')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ ...validSchedule, destinationIata: 'DXB' });
    expect(sameAirport.status).toBe(400);
  });

  it('prevents two concurrent customers from buying the last seat', async () => {
    const lastSeatFlight = await FlightSchedule.create({
      flightNumber: 'BH999',
      originIata: 'BOM',
      destinationIata: 'SIN',
      departureUtc: new Date(Date.now() + 5 * 86_400_000),
      arrivalUtc: new Date(Date.now() + 5 * 86_400_000 + 5 * 3_600_000),
      aircraftRegistration: 'VT-BHA',
      aircraftModel: 'A320neo',
      seatsTotal: 1,
      seatsAvailable: 1,
      baseFareINR: 15000,
      gstRatePct: 5,
      status: 'SCHEDULED',
      dataLabel: 'SIMULATED',
    });

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${custToken}`)
        .set('Idempotency-Key', 'race-seat-1')
        .send({
          flightScheduleId: lastSeatFlight._id.toString(),
          customerEmail: 'buyer1@example.com',
          passengers: [{ fullName: 'Passenger One' }],
        }),
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${custToken}`)
        .set('Idempotency-Key', 'race-seat-2')
        .send({
          flightScheduleId: lastSeatFlight._id.toString(),
          customerEmail: 'buyer2@example.com',
          passengers: [{ fullName: 'Passenger Two' }],
        }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const refreshed = await FlightSchedule.findById(lastSeatFlight._id).lean();
    expect(refreshed?.seatsAvailable).toBe(0);
  });

  it('blocks backup hotel booking when undisciplined/undisclosed', async () => {
    const flight = await FlightSchedule.findOne({ flightNumber: 'BH402' }).lean();
    const res = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'hotel-backup-block')
      .send({
        flightScheduleId: flight!._id.toString(),
        customerEmail: 'buyer@example.com',
        passengers: [{ fullName: 'Meera Shah' }],
        hotelBackupRequired: true,
        hotelBackupDisclosed: false,
      });
    expect(res.status).toBe(409);
  });

  it('separates deferred ticket revenue from flown revenue and restores inventory on cancellation', async () => {
    const flight = await FlightSchedule.findOne({ flightNumber: 'BH402' }).lean();
    const seatsBefore = flight!.seatsAvailable;

    // 1. Book
    const bk = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'rev-flow-bk-1')
      .send({
        flightScheduleId: flight!._id.toString(),
        customerEmail: 'buyer@example.com',
        passengers: [{ fullName: 'Meera Shah' }],
      });
    expect(bk.status).toBe(201);
    const pnr = bk.body.data.pnr;

    // 2. Pay -> Deferred Revenue
    const pay = await request(app)
      .post(`/api/v1/bookings/${pnr}/pay`)
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'rev-flow-pay-1')
      .send({ simulateOutcome: 'SUCCESS' });
    expect(pay.status).toBe(200);
    expect(pay.body.data.ticketStatus).toBe('ISSUED');

    const tb1 = await request(app).get('/api/v1/ledger/trial-balance').set('Authorization', `Bearer ${mdToken}`);
    expect(tb1.body.data.balanced).toBe(true);
    expect(tb1.body.data.highlights.deferredTicketRevenueINR).toBe(10000);
    expect(tb1.body.data.highlights.flownPassengerRevenueINR).toBe(0);

    // 3. Mark flown -> Flown Revenue
    const flown = await request(app)
      .post(`/api/v1/bookings/${pnr}/mark-flown`)
      .set('Authorization', `Bearer ${mdToken}`);
    expect(flown.status).toBe(200);
    const tb2 = await request(app).get('/api/v1/ledger/trial-balance').set('Authorization', `Bearer ${mdToken}`);
    expect(tb2.body.data.balanced).toBe(true);
    expect(tb2.body.data.highlights.deferredTicketRevenueINR).toBe(0);
    expect(tb2.body.data.highlights.flownPassengerRevenueINR).toBe(10000);

    // 4. Separate booking cancel -> restores seat & creates refund liability
    const bk2 = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'cancel-flow-bk-2')
      .send({
        flightScheduleId: flight!._id.toString(),
        customerEmail: 'buyer@example.com',
        passengers: [{ fullName: 'Rohan Shah' }],
      });
    const pnr2 = bk2.body.data.pnr;
    await request(app)
      .post(`/api/v1/bookings/${pnr2}/pay`)
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'cancel-flow-pay-2')
      .send({ simulateOutcome: 'SUCCESS' });
    const cancel = await request(app)
      .post(`/api/v1/bookings/${pnr2}/cancel`)
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'cancel-flow-can-2');
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.paymentStatus).toBe('REFUND_PENDING');

    const flightAfter = await FlightSchedule.findById(flight!._id).lean();
    expect(flightAfter!.seatsAvailable).toBe(seatsBefore - 1); // only flown booking still occupies a seat
  });

  it('prices ECONOMY, PREMIUM_ECONOMY, and BUSINESS distinctly on search and enforces authoritative cabin fares on booking', async () => {
    const searchEco = await request(app).get('/api/v1/public/flights/search?origin=DEL&destination=DXB&cabin=ECONOMY');
    const searchBiz = await request(app).get('/api/v1/public/flights/search?origin=DEL&destination=DXB&cabin=BUSINESS');
    expect(searchEco.status).toBe(200);
    expect(searchBiz.status).toBe(200);

    const ecoOffer = searchEco.body.data.offers[0];
    const bizOffer = searchBiz.body.data.offers[0];
    expect(ecoOffer.cabinFares.ECONOMY.totalPriceWithTaxesINR).toBeLessThan(
      ecoOffer.cabinFares.PREMIUM_ECONOMY.totalPriceWithTaxesINR
    );
    expect(ecoOffer.cabinFares.PREMIUM_ECONOMY.totalPriceWithTaxesINR).toBeLessThan(
      ecoOffer.cabinFares.BUSINESS.totalPriceWithTaxesINR
    );
    expect(bizOffer.baseFareINR).toBe(ecoOffer.cabinFares.BUSINESS.baseFareINR);
    expect(bizOffer.totalPriceWithTaxesINR).toBe(ecoOffer.cabinFares.BUSINESS.totalPriceWithTaxesINR);
    expect(bizOffer.cabinFares.BUSINESS.gstRatePct).toBe(12);
    expect(ecoOffer.cabinFares.ECONOMY.gstRatePct).toBe(5);

    const flightId = ecoOffer.legs[0]._id;
    const bizBook = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'cabin-biz-booking-test')
      .send({
        flightScheduleId: flightId,
        cabinClass: 'BUSINESS',
        customerEmail: 'buyer@example.com',
        passengers: [{ fullName: 'Vikram Singh', seatNumber: '2K' }],
      });
    expect(bizBook.status).toBe(201);
    expect(bizBook.body.data.cabinClass).toBe('BUSINESS');
    expect(bizBook.body.data.baseFareINR).toBe(ecoOffer.cabinFares.BUSINESS.baseFareINR);
    expect(bizBook.body.data.taxINR).toBe(ecoOffer.cabinFares.BUSINESS.taxINR);
    expect(bizBook.body.data.totalINR).toBe(ecoOffer.cabinFares.BUSINESS.totalPriceWithTaxesINR);

    // Clean up held seat so DB state stays tidy
    await request(app)
      .post(`/api/v1/bookings/${bizBook.body.data.pnr}/cancel`)
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', 'cabin-biz-cancel-test');
  });
});
