import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { createApp } from '../server';
import { DecisionInboxItem } from '../models/DecisionInbox';
import { HiringJob, TrainingPlan } from '../models/CrewDuty';
import { Loan } from '../models/Loan';
import { SimulationClock } from '../models/SimulationClock';
import { computeTrialBalance } from '../core/doubleEntryEngine';

const app = createApp();
let mdToken = '';

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await seedFoundationData();

  const login = await request(app).post('/api/v1/auth/login').send({
    email: env.mdInitialEmail,
    password: env.mdInitialPassword,
  });
  mdToken = login.body.token;
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Day-1 Start Airline Autonomous Launch Orchestrator', () => {
  it('kicks off all departments on first click and is idempotent on second click', async () => {
    const first = await request(app)
      .post('/api/v1/airline/start-day-one')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({});

    expect(first.status).toBe(200);
    expect(first.body.data.steps.length).toBe(6);
    expect(first.body.data.tickSummary.agentsRun.length).toBeGreaterThanOrEqual(6);

    const tb = await computeTrialBalance();
    expect(tb.balanced).toBe(true);
    expect(tb.highlights.cashReceivedBalanceINR).toBe(100_000_000);

    expect(await Loan.countDocuments({ loanCode: 'LN-DAY1-01' })).toBe(1);
    expect(await DecisionInboxItem.countDocuments({ inboxCode: { $in: ['INB-DAY1-A350', 'INB-DAY1-B787', 'INB-DAY1-RT-DXB', 'INB-DAY1-RT-SIN'] } })).toBe(4);
    expect(await HiringJob.countDocuments()).toBe(4);
    expect(await TrainingPlan.countDocuments()).toBe(1);

    const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
    expect(clock?.mode).toBe('FAST_FORWARD');
    expect(clock?.speedMultiplier).toBe(60);

    // Second click creates ZERO duplicates
    const second = await request(app)
      .post('/api/v1/airline/start-day-one')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({});
    expect(second.status).toBe(200);
    expect(await Loan.countDocuments({ loanCode: 'LN-DAY1-01' })).toBe(1);
    expect(await DecisionInboxItem.countDocuments()).toBe(4);
    expect(await HiringJob.countDocuments()).toBe(4);
  });

  it('requires confirm="RESET" AND valid MD password to reset to Day 0, and blocks publishing flights without a READY aircraft', async () => {
    const badReset = await request(app)
      .post('/api/v1/airline/reset')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ confirm: 'NOPE', password: env.mdInitialPassword });
    expect(badReset.status).toBe(400);

    const wrongPwd = await request(app)
      .post('/api/v1/airline/reset')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ confirm: 'RESET', password: 'wrong-password-123' });
    expect(wrongPwd.status).toBe(401);
    expect(await DecisionInboxItem.countDocuments()).toBe(4);

    const reset = await request(app)
      .post('/api/v1/airline/reset')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ confirm: 'RESET', password: env.mdInitialPassword });
    expect(reset.status).toBe(200);
    expect(await DecisionInboxItem.countDocuments()).toBe(0);
    expect(await Loan.countDocuments()).toBe(0);
    expect(await HiringJob.countDocuments()).toBe(0);

    // After reset, zero READY aircraft exist -> publishing a flight must be blocked (409)
    const dep = new Date(Date.now() + 2 * 86_400_000);
    const arr = new Date(dep.getTime() + 4 * 3_600_000);
    const blocked = await request(app)
      .post('/api/v1/flights')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        flightNumber: 'BH999',
        originIata: 'DEL',
        destinationIata: 'DXB',
        departureUtc: dep.toISOString(),
        arrivalUtc: arr.toISOString(),
        aircraftRegistration: 'VT-NOPE',
        aircraftModel: 'A350-900',
        seatsTotal: 280,
        baseFareINR: 15000,
      });
    expect(blocked.status).toBe(409);
  });
});
