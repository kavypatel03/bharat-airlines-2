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
});
