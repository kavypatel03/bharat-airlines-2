import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { createApp } from '../server';
import { AutopilotState, DecisionInboxItem } from '../models/DecisionInbox';
import { ApprovalPolicy } from '../models/ApprovalPolicy';
import { routeActionByPolicy } from '../core/autonomousSimEngine';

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
  await DecisionInboxItem.deleteMany({});
  await AutopilotState.deleteMany({});
  await ApprovalPolicy.deleteMany({});
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Step 1B Approval Policy', () => {
  it('does NOT create inbox items for single crew hire or routine operations — posts MD update instead', async () => {
    const routineCases = [
      { category: 'SINGLE_CREW_HIRE' as const, inboxCode: 'INB-CREW-1', title: 'Hire 1 First Officer (B787-9)' },
      { category: 'ROSTER_CHANGE' as const, inboxCode: 'INB-ROS-1', title: 'Swap Captain duty window' },
      { category: 'RETIRE_AIRCRAFT_PAST_LIFE_LIMIT' as const, inboxCode: 'INB-RET-1', title: 'Retire VT-OLD past life limit' },
      { category: 'AIRCRAFT_SWAP' as const, inboxCode: 'INB-SWP-1', title: 'Swap tail on BH402 due to tech check' },
      { category: 'EXPENSE' as const, inboxCode: 'INB-EXP-SM', title: 'Buy catering carts', amountINR: 120_000 },
    ];

    for (const rc of routineCases) {
      const result = await routeActionByPolicy({
        category: rc.category,
        inboxCode: rc.inboxCode,
        title: rc.title,
        department: 'CREW',
        raisedByAgent: 'Ops Agent',
        summary: rc.title,
        recommendation: 'Proceed automatically.',
        actionType: 'PRICING_REVIEW',
        amountINR: rc.amountINR,
      });
      expect(result.queuedInbox).toBe(false);
    }

    expect(await DecisionInboxItem.countDocuments()).toBe(0);
    const state = await AutopilotState.findOne({ singletonKey: 'AUTOPILOT' }).lean();
    expect(state?.mdUpdates.length).toBe(routineCases.length);
  });

  it('queues MD inbox items ONLY for aircraft, loans, new intl routes, large expenses/contracts/hiring, pricing strategy, and compliance', async () => {
    const lease = await routeActionByPolicy({
      category: 'LEASE_AIRCRAFT',
      inboxCode: 'INB-POL-LEASE',
      title: 'Lease A350-900',
      department: 'FLEET',
      raisedByAgent: 'Fleet Agent',
      summary: 'Dry-lease 1x A350-900.',
      recommendation: 'Approve lease.',
      actionType: 'LEASE_AIRCRAFT',
    });
    expect(lease.queuedInbox).toBe(true);

    const largeExp = await routeActionByPolicy({
      category: 'EXPENSE',
      inboxCode: 'INB-POL-EXP',
      title: 'Hangars upgrade',
      department: 'FINANCE',
      raisedByAgent: 'Finance Agent',
      summary: 'Capex above limit.',
      recommendation: 'Approve spend.',
      actionType: 'PRICING_REVIEW',
      amountINR: 2_000_000,
    });
    expect(largeExp.queuedInbox).toBe(true);

    const bigHire = await routeActionByPolicy({
      category: 'HIRING_PLAN',
      inboxCode: 'INB-POL-HIRE',
      title: 'Hire 12 pilots batch',
      department: 'CREW',
      raisedByAgent: 'Crew Agent',
      summary: 'Batch hiring above limit.',
      recommendation: 'Approve batch.',
      actionType: 'PRICING_REVIEW',
      headcount: 12,
    });
    expect(bigHire.queuedInbox).toBe(true);

    expect(await DecisionInboxItem.countDocuments()).toBe(3);
  });

  it('supports GET and PATCH /approval-policy for editable thresholds', async () => {
    const getRes = await request(app).get('/api/v1/approval-policy').set('Authorization', `Bearer ${mdToken}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.expenseLimitINR).toBe(500_000);

    const patchRes = await request(app)
      .patch('/api/v1/approval-policy')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ expenseLimitINR: 1_500_000, hiringPlanHeadcountLimit: 10 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.expenseLimitINR).toBe(1_500_000);
    expect(patchRes.body.data.hiringPlanHeadcountLimit).toBe(10);

    // Expense of 1,000,000 is now auto-approved (within 1,500,000 limit)
    const exp = await routeActionByPolicy({
      category: 'EXPENSE',
      inboxCode: 'INB-POL-EXP-AFTER',
      title: 'Spare brakes purchase',
      department: 'FINANCE',
      raisedByAgent: 'MCC Agent',
      summary: 'Now under raised expense limit.',
      recommendation: 'Auto-approve.',
      actionType: 'PRICING_REVIEW',
      amountINR: 1_000_000,
    });
    expect(exp.queuedInbox).toBe(false);
  });
});
