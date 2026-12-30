import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { createApp } from '../server';
import { AircraftTail } from '../models/Airworthiness';
import { FlightSchedule } from '../models/Commercial';
import { AutopilotState } from '../models/DecisionInbox';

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
  await AutopilotState.deleteMany({});
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Step 6 All 12 OCC Desks', () => {
  it('loads real data from every OCC desk endpoint', async () => {
    const paths = [
      '/api/v1/occ/network',
      '/api/v1/occ/aog',
      '/api/v1/occ/early-warnings',
      '/api/v1/occ/crisis',
      '/api/v1/occ/security',
      '/api/v1/occ/daily-report',
      '/api/v1/occ/crew-desk',
      '/api/v1/occ/ground-catering',
      '/api/v1/occ/fuel-desk',
      '/api/v1/occ/hotel-taxi',
      '/api/v1/occ/disruptions',
    ];
    for (const path of paths) {
      const res = await request(app).get(path).set('Authorization', `Bearer ${mdToken}`);
      expect(res.status, path).toBe(200);
      expect(res.body.data).toBeTruthy();
    }
  });

  it('raises an early warning before delay when a weather event is logged', async () => {
    await FlightSchedule.create({
      flightNumber: 'BH777',
      originIata: 'DEL',
      destinationIata: 'BOM',
      departureUtc: new Date('2027-01-03T10:00:00.000Z'),
      arrivalUtc: new Date('2027-01-03T12:15:00.000Z'),
      aircraftRegistration: 'VT-WX1',
      aircraftModel: 'A320neo',
      seatsTotal: 180,
      seatsAvailable: 180,
      baseFareINR: 5200,
      status: 'SCHEDULED',
    });

    const wxRes = await request(app)
      .post('/api/v1/occ/early-warnings/weather')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        airportIata: 'DEL',
        condition: 'Dense winter fog (RVR 200m)',
        severity: 'SEVERE',
        predictedDelayMinutes: 90,
      });

    expect(wxRes.status).toBe(201);
    expect(wxRes.body.data.affectedFlights).toContain('BH777');

    // Flight is still SCHEDULED (warning raised BEFORE actual delay)
    const fl = await FlightSchedule.findOne({ flightNumber: 'BH777' }).lean();
    expect(fl?.status).toBe('SCHEDULED');

    const warningsRes = await request(app).get('/api/v1/occ/early-warnings').set('Authorization', `Bearer ${mdToken}`);
    expect(warningsRes.body.data.weatherWarnings.length).toBeGreaterThanOrEqual(1);
  });

  it('blocks dispatch release when aircraft has open NO_GO defect and allows when READY', async () => {
    await AircraftTail.create([
      {
        registration: 'VT-BAD',
        modelCode: 'B787-9',
        ownership: 'LEASED',
        operationalStatus: 'GROUNDED',
        baseAirportIata: 'DEL',
        nextInspectionDueAt: new Date('2027-06-01T00:00:00.000Z'),
        defects: [
          {
            defectCode: 'DEF-01',
            logType: 'TECH_LOG',
            description: 'Hydraulic leak on main gear',
            severity: 'NO_GO',
            resolved: false,
          },
        ],
        releaseRecords: [],
        lifeLimitedParts: [],
      },
      {
        registration: 'VT-GOOD',
        modelCode: 'B787-9',
        ownership: 'LEASED',
        operationalStatus: 'READY',
        baseAirportIata: 'DEL',
        nextInspectionDueAt: new Date('2027-06-01T00:00:00.000Z'),
        defects: [],
        releaseRecords: [],
        lifeLimitedParts: [],
      },
    ]);

    await FlightSchedule.create([
      {
        flightNumber: 'BH910',
        originIata: 'DEL',
        destinationIata: 'DXB',
        departureUtc: new Date('2027-01-03T10:00:00.000Z'),
        arrivalUtc: new Date('2027-01-03T14:00:00.000Z'),
        aircraftRegistration: 'VT-BAD',
        aircraftModel: 'B787-9',
        seatsTotal: 280,
        seatsAvailable: 280,
        baseFareINR: 14000,
        status: 'SCHEDULED',
      },
      {
        flightNumber: 'BH911',
        originIata: 'DEL',
        destinationIata: 'DXB',
        departureUtc: new Date('2027-01-03T12:00:00.000Z'),
        arrivalUtc: new Date('2027-01-03T16:00:00.000Z'),
        aircraftRegistration: 'VT-GOOD',
        aircraftModel: 'B787-9',
        seatsTotal: 280,
        seatsAvailable: 280,
        baseFareINR: 14000,
        status: 'SCHEDULED',
      },
    ]);

    const blocked = await request(app)
      .post('/api/v1/occ/dispatch-release/BH910/release')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({});
    expect(blocked.status).toBe(409);
    expect(blocked.body.blockers.length).toBeGreaterThanOrEqual(1);

    const allowed = await request(app)
      .post('/api/v1/occ/dispatch-release/BH911/release')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({});
    expect(allowed.status).toBe(200);
    expect(allowed.body.data.released).toBe(true);
    expect(allowed.body.data.totalFuelKg).toBeGreaterThan(0);
  });
});
