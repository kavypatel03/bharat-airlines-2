import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { createApp } from '../server';
import { runTick } from '../core/tick';
import { SimulationClock } from '../models/SimulationClock';
import { AgentActivityLog, AgentControl } from '../models/AgentActivityLog';
import { BookingOrder, FlightSchedule } from '../models/Commercial';
import { AircraftTail } from '../models/Airworthiness';
import { CrewMember, HiringJob } from '../models/CrewDuty';

const app = createApp();
let mdToken = '';
const originalTickSecret = process.env.TICK_SECRET;

beforeAll(async () => {
  process.env.TICK_SECRET = 'test-tick-secret-123';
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
  await AgentActivityLog.deleteMany({});
  await AgentControl.deleteMany({});
  await BookingOrder.deleteMany({});
  await FlightSchedule.deleteMany({});
  await AircraftTail.deleteMany({});
  await SimulationClock.findOneAndUpdate(
    { singletonKey: 'GLOBAL_CLOCK' },
    {
      $set: {
        simTime: new Date('2027-01-01T00:00:00.000Z'),
        mode: 'FAST_FORWARD',
        speedMultiplier: 60,
        lastTickAt: new Date('2027-01-01T00:00:00.000Z'),
        lastUpdatedWallTime: new Date('2027-01-01T00:00:00.000Z'),
        lockOwner: null,
        lockExpiresAt: null,
        totalTicks: 0,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
});

afterAll(async () => {
  process.env.TICK_SECRET = originalTickSecret;
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Step 2 Tick & Agents Engine', () => {
  it('returns 401 on POST /internal/tick without valid secret and 200 with valid secret', async () => {
    const noSecret = await request(app).post('/api/v1/internal/tick').send({});
    expect(noSecret.status).toBe(401);

    const wrongSecret = await request(app)
      .post('/api/v1/internal/tick')
      .set('x-tick-secret', 'wrong')
      .send({});
    expect(wrongSecret.status).toBe(401);

    const ok = await request(app)
      .post('/api/v1/internal/tick')
      .set('x-tick-secret', 'test-tick-secret-123')
      .send({ advanceSimHours: 1 });
    expect(ok.status).toBe(200);
    expect(ok.body.data.skipped).toBe(false);
    expect(ok.body.data.agentsRun.length).toBeGreaterThanOrEqual(6);
  });

  it('calling runTick twice concurrently is safe and lock prevents overlapping execution', async () => {
    const [r1, r2] = await Promise.all([
      runTick({ advanceSimHours: 1 }),
      runTick({ advanceSimHours: 1 }),
    ]);

    const ranCount = [r1, r2].filter((r) => !r.skipped).length;
    expect(ranCount).toBeGreaterThanOrEqual(1);
    const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
    expect(clock?.lockOwner).toBeNull();
  });

  it('advances flights, creates simulated bookings, and logs >= 6 agents after 6 simulated hours', async () => {
    await AircraftTail.create({
      registration: 'VT-TCK',
      modelCode: 'B787-9',
      ownership: 'LEASED',
      operationalStatus: 'READY',
      baseAirportIata: 'DEL',
      nextInspectionDueAt: new Date('2027-06-01T00:00:00.000Z'),
      defects: [],
      releaseRecords: [],
      lifeLimitedParts: [],
    });

    await FlightSchedule.create([
      {
        flightNumber: 'BH901',
        originIata: 'DEL',
        destinationIata: 'DXB',
        departureUtc: new Date('2027-01-01T01:00:00.000Z'),
        arrivalUtc: new Date('2027-01-01T05:00:00.000Z'),
        aircraftRegistration: 'VT-TCK',
        aircraftModel: 'B787-9',
        seatsTotal: 200,
        seatsAvailable: 200,
        baseFareINR: 12000,
        gstRatePct: 5,
        status: 'SCHEDULED',
      },
      {
        flightNumber: 'BH902',
        originIata: 'DXB',
        destinationIata: 'DEL',
        departureUtc: new Date('2027-01-01T10:00:00.000Z'),
        arrivalUtc: new Date('2027-01-01T14:00:00.000Z'),
        aircraftRegistration: 'VT-TCK',
        aircraftModel: 'B787-9',
        seatsTotal: 200,
        seatsAvailable: 200,
        baseFareINR: 11000,
        gstRatePct: 5,
        status: 'SCHEDULED',
      },
    ]);

    const tick = await runTick({ advanceSimHours: 6 });
    expect(tick.skipped).toBe(false);
    expect(tick.errors.length).toBe(0);
    expect(tick.agentsRun.length).toBeGreaterThanOrEqual(6);

    // BH901 (01:00-05:00) should have ARRIVED by 06:00
    const bh901 = await FlightSchedule.findOne({ flightNumber: 'BH901' }).lean();
    expect(bh901?.status).toBe('ARRIVED');

    // Fleet agent should have added hours/cycle for arrived BH901
    const tail = await AircraftTail.findOne({ registration: 'VT-TCK' }).lean();
    expect(tail?.totalCycles).toBe(1);
    expect(tail?.totalFlightHours).toBe(4);

    // Simulated booking created by demand agent
    const bookings = await BookingOrder.countDocuments({ dataLabel: 'SIMULATED' });
    expect(bookings).toBeGreaterThanOrEqual(1);

    // At least 6 distinct agents wrote activity logs
    const agentsWithLogs = await AgentActivityLog.distinct('agent');
    expect(agentsWithLogs.length).toBeGreaterThanOrEqual(6);
  });

  it('continues from lastTickAt after restart and respects paused agents via /agents API', async () => {
    await runTick({ advanceSimHours: 2 });
    const afterFirst = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
    expect(afterFirst?.totalTicks).toBe(1);
    expect(afterFirst?.simTime.toISOString()).toBe('2027-01-01T02:00:00.000Z');

    // Pause pricing agent via API
    const pauseRes = await request(app)
      .patch('/api/v1/agents/pricing')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ paused: true, limits: { maxMultiplier: 1.3 } });
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.data.paused).toBe(true);

    // Next tick skips pricing and advances cleanly from 02:00 to 03:00
    const second = await runTick({ advanceSimHours: 1 });
    expect(second.agentsSkipped).toContain('pricing');
    expect(second.simTime).toBe('2027-01-01T03:00:00.000Z');

    const listRes = await request(app).get('/api/v1/agents').set('Authorization', `Bearer ${mdToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBe(7);
  });

  it('crewAgent actively fills open hiring jobs, hires missing crew, and clears waitingForCrew on flights', async () => {
    await CrewMember.deleteMany({});
    await HiringJob.deleteMany({});
    await FlightSchedule.deleteMany({});

    await HiringJob.create({
      jobCode: 'HIRE-TEST-A350-CAP',
      aircraftModel: 'A350-900',
      baseAirportIata: 'DEL',
      role: 'CAPTAIN',
      headcountNeeded: 2,
      status: 'OPEN',
      reason: 'Need rated captains',
    });

    await FlightSchedule.create({
      flightNumber: 'BH501',
      originIata: 'DEL',
      destinationIata: 'SIN',
      departureUtc: new Date('2027-01-20T06:00:00.000Z'),
      arrivalUtc: new Date('2027-01-20T11:30:00.000Z'),
      aircraftRegistration: 'VT-BHB',
      aircraftModel: 'A350-900',
      seatsTotal: 300,
      seatsAvailable: 300,
      baseFareINR: 18500,
      status: 'SCHEDULED',
      waitingForCrew: true,
    });

    const tick = await runTick({ advanceSimHours: 1 });
    expect(tick.errors.length).toBe(0);

    const job = await HiringJob.findOne({ jobCode: 'HIRE-TEST-A350-CAP' }).lean();
    expect(job?.status).toBe('FILLED');

    // CrewAgent hired Captain (2 from job) + First Officer (1) + Cabin Crew (1)
    expect(await CrewMember.countDocuments({ baseAirportIata: 'DEL', ratedModels: 'A350-900' })).toBeGreaterThanOrEqual(3);

    // WAIT CREW is now cleared!
    const flight = await FlightSchedule.findOne({ flightNumber: 'BH501' }).lean();
    expect(flight?.waitingForCrew).toBe(false);
  });
});
