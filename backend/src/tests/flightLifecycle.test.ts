import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { createApp } from '../server';
import { AircraftTail } from '../models/Airworthiness';
import { FlightSchedule } from '../models/Commercial';
import { TrafficRight } from '../models/TrafficRight';
import { SimulationClock } from '../models/SimulationClock';
import {
  AIRPORTS,
  computeLivePosition,
  interpolateGreatCircle,
  propagateAircraftDelay,
  resolveLifecycleStatus,
} from '../core/flightLifecycle';

const app = createApp();
let mdToken = '';

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await seedFoundationData();

  const mdLogin = await request(app).post('/api/v1/auth/login').send({
    email: env.mdInitialEmail,
    password: env.mdInitialPassword,
  });
  mdToken = mdLogin.body.token;
});

beforeEach(async () => {
  await AircraftTail.deleteMany({});
  await FlightSchedule.deleteMany({});
  await TrafficRight.deleteMany({});
  await SimulationClock.findOneAndUpdate(
    { singletonKey: 'GLOBAL_CLOCK' },
    { $set: { simTime: new Date('2027-01-01T12:00:00.000Z') } },
    { upsert: true, returnDocument: 'after' }
  );
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Step 3 Flight Lifecycle & Live Tracking', () => {
  it('moves flight statuses in exact ordered sequence as the clock advances', () => {
    const dep = new Date('2027-01-01T10:00:00.000Z');
    const arr = new Date('2027-01-01T14:00:00.000Z');
    const flight = {
      departureUtc: dep,
      arrivalUtc: arr,
      status: 'SCHEDULED' as const,
    };

    expect(resolveLifecycleStatus(flight, new Date('2027-01-01T06:00:00.000Z'))).toBe('SCHEDULED');
    expect(resolveLifecycleStatus(flight, new Date('2027-01-01T08:00:00.000Z'))).toBe('CHECK_IN');
    expect(resolveLifecycleStatus(flight, new Date('2027-01-01T09:30:00.000Z'))).toBe('BOARDING');
    expect(resolveLifecycleStatus(flight, new Date('2027-01-01T10:05:00.000Z'))).toBe('DEPARTED');
    expect(resolveLifecycleStatus(flight, new Date('2027-01-01T12:00:00.000Z'))).toBe('AIRBORNE');
    expect(resolveLifecycleStatus(flight, new Date('2027-01-01T13:50:00.000Z'))).toBe('APPROACH');
    expect(resolveLifecycleStatus(flight, new Date('2027-01-01T14:05:00.000Z'))).toBe('LANDED');
    expect(resolveLifecycleStatus(flight, new Date('2027-01-01T14:30:00.000Z'))).toBe('TURNAROUND');
    expect(resolveLifecycleStatus(flight, new Date('2027-01-01T15:30:00.000Z'))).toBe('ARRIVED');
  });

  it('computes great-circle position near the midpoint at 50% progress', () => {
    const mid = interpolateGreatCircle(AIRPORTS.DEL, AIRPORTS.DXB, 0.5);
    const avgLat = (AIRPORTS.DEL.lat + AIRPORTS.DXB.lat) / 2;
    const avgLon = (AIRPORTS.DEL.lon + AIRPORTS.DXB.lon) / 2;
    expect(Math.abs(mid.lat - avgLat)).toBeLessThan(1.5);
    expect(Math.abs(mid.lon - avgLon)).toBeLessThan(1.5);

    const pos = computeLivePosition(
      {
        originIata: 'DEL',
        destinationIata: 'DXB',
        departureUtc: new Date('2027-01-01T10:00:00.000Z'),
        arrivalUtc: new Date('2027-01-01T14:00:00.000Z'),
        status: 'AIRBORNE',
      },
      new Date('2027-01-01T12:00:00.000Z')
    );
    expect(pos.progressPct).toBe(50);
    expect(pos.isAirborne).toBe(true);
    expect(pos.altitudeFt).toBe(37000);
    expect(pos.minutesToLanding).toBe(120);
  });

  it('propagates delay on flight 1 to flight 2 on the same aircraft when turnaround is breached', async () => {
    await FlightSchedule.create([
      {
        flightNumber: 'BH811',
        originIata: 'DEL',
        destinationIata: 'DXB',
        departureUtc: new Date('2027-01-01T10:00:00.000Z'),
        arrivalUtc: new Date('2027-01-01T14:00:00.000Z'),
        aircraftRegistration: 'VT-DLY',
        aircraftModel: 'B787-9',
        seatsTotal: 280,
        seatsAvailable: 280,
        baseFareINR: 14000,
        status: 'SCHEDULED',
      },
      {
        flightNumber: 'BH812',
        originIata: 'DXB',
        destinationIata: 'DEL',
        departureUtc: new Date('2027-01-01T15:00:00.000Z'), // 60 min turnaround gap
        arrivalUtc: new Date('2027-01-01T18:30:00.000Z'),
        aircraftRegistration: 'VT-DLY',
        aircraftModel: 'B787-9',
        seatsTotal: 280,
        seatsAvailable: 280,
        baseFareINR: 13500,
        status: 'SCHEDULED',
      },
    ]);

    const chain = await propagateAircraftDelay({
      aircraftRegistration: 'VT-DLY',
      flightNumber: 'BH811',
      addMinutes: 90,
      reason: 'Headwind & ATC slot hold',
    });

    expect(chain.length).toBe(2);
    const f2 = await FlightSchedule.findOne({ flightNumber: 'BH812' }).lean();
    expect(f2?.delayMinutes).toBe(75); // pushed to keep 45 min turnaround after 15:30 arrival
    expect(f2?.delayedByFlightNumber).toBe('BH811');
  });

  it('returns active routes separately from routeIdeas and serves fleet + live endpoints', async () => {
    await AircraftTail.create({
      registration: 'VT-FLT',
      modelCode: 'A350-900',
      ownership: 'LEASED',
      operationalStatus: 'READY',
      baseAirportIata: 'DEL',
      nextInspectionDueAt: new Date('2027-08-01T00:00:00.000Z'),
      defects: [],
      releaseRecords: [],
      lifeLimitedParts: [],
    });

    await FlightSchedule.create({
      flightNumber: 'BH510',
      originIata: 'BOM',
      destinationIata: 'SIN',
      departureUtc: new Date('2027-01-01T10:00:00.000Z'),
      arrivalUtc: new Date('2027-01-01T15:30:00.000Z'),
      aircraftRegistration: 'VT-FLT',
      aircraftModel: 'A350-900',
      seatsTotal: 300,
      seatsAvailable: 300,
      baseFareINR: 19000,
      status: 'AIRBORNE',
    });

    await TrafficRight.create([
      { routeCode: 'BOM-SIN', originIata: 'BOM', destinationIata: 'SIN', countryPair: 'IN-SG', isInternational: true, status: 'APPROVED' },
      { routeCode: 'DEL-SYD', originIata: 'DEL', destinationIata: 'SYD', countryPair: 'IN-AU', isInternational: true, status: 'APPLIED' },
    ]);

    const routesRes = await request(app).get('/api/v1/routes/status').set('Authorization', `Bearer ${mdToken}`);
    expect(routesRes.status).toBe(200);
    expect(routesRes.body.data.activeRoutes.map((r: { routeCode: string }) => r.routeCode)).toContain('BOM-SIN');
    expect(routesRes.body.data.activeRoutes.map((r: { routeCode: string }) => r.routeCode)).not.toContain('DEL-SYD');
    expect(routesRes.body.data.routeIdeas.map((r: { routeCode: string }) => r.routeCode)).toContain('DEL-SYD');

    const fleetRes = await request(app).get('/api/v1/fleet/aircraft').set('Authorization', `Bearer ${mdToken}`);
    expect(fleetRes.status).toBe(200);
    expect(fleetRes.body.data.aircraft[0].registration).toBe('VT-FLT');
    expect(fleetRes.body.data.aircraft[0].photoUrl).toBe('/aircraft/a350-900.jpg');

    const detailRes = await request(app).get('/api/v1/fleet/aircraft/VT-FLT').set('Authorization', `Bearer ${mdToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.upcomingFlights.length).toBe(1);

    const liveRes = await request(app).get('/api/v1/flights/live').set('Authorization', `Bearer ${mdToken}`);
    expect(liveRes.status).toBe(200);
    expect(liveRes.body.data.flights.length).toBe(1);
    expect(liveRes.body.data.flights[0].isAirborne).toBe(true);
  });
});
