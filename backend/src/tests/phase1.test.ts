import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { createApp } from '../server';
import { JournalEntry } from '../models/DoubleEntryLedger';
import { AuditEvent } from '../models/AuditEvent';

const app = createApp();
let mdToken = '';
let customerToken = '';

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await seedFoundationData();

  const mdLogin = await request(app).post('/api/v1/auth/login').send({
    email: env.mdInitialEmail,
    password: env.mdInitialPassword,
  });
  expect(mdLogin.status).toBe(200);
  mdToken = mdLogin.body.token;

  const custReg = await request(app).post('/api/v1/auth/register').send({
    email: 'traveller@example.com',
    password: 'StrongPassword@123',
    fullName: 'Aarav Patel',
    consentMarketing: false,
    consentPartnerSharing: false,
  });
  expect(custReg.status).toBe(201);
  customerToken = custReg.body.token;
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Phase 1 Foundation Tests', () => {
  it('uses an isolated *_test MongoDB database', () => {
    expect(mongoose.connection.name.endsWith('_test')).toBe(true);
  });

  it('returns labelled health payload and shared theme/contract without demo endpoints', async () => {
    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.meta.dataLabel).toBe('REAL');
    expect(health.body.data.paymentMode).toBe('sandbox');

    const contract = await request(app).get('/api/v1/shared/contract');
    expect(contract.status).toBe(200);
    expect(contract.body.contractVersion).toBe('2.0.0');
    expect(JSON.stringify(contract.body).toLowerCase()).not.toContain('/demo');
  });

  it('enforces 9-role least-privilege RBAC and blocks self-signup as privileged role', async () => {
    const badSignup = await request(app).post('/api/v1/auth/register').send({
      email: 'hacker@example.com',
      password: 'Password@123',
      fullName: 'Unauthorized',
      role: 'MD',
    });
    expect(badSignup.status).toBe(403);

    const custLedger = await request(app)
      .get('/api/v1/ledger/trial-balance')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(custLedger.status).toBe(403);

    const engineerCreate = await request(app)
      .post('/api/v1/auth/staff')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        email: 'chief.eng@bharatairlines.in',
        password: 'EngineerPassword@123',
        fullName: 'Priya Nair',
        role: 'ENGINEER',
        licenceNumber: 'DGCA-AME-9042',
        mfaEnabled: true,
      });
    expect(engineerCreate.status).toBe(201);
    expect(engineerCreate.body.user.role).toBe('ENGINEER');
  });

  it('supports session revocation via logout-all', async () => {
    const tempReg = await request(app).post('/api/v1/auth/register').send({
      email: 'revoke@example.com',
      password: 'Password@123',
      fullName: 'Revoke Test',
    });
    const token = tempReg.body.token;
    const revokeRes = await request(app).post('/api/v1/auth/logout-all').set('Authorization', `Bearer ${token}`);
    expect(revokeRes.status).toBe(200);

    const meAfter = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(meAfter.status).toBe(401);
  });

  it('enforces balanced double-entry accounting, separates deferred vs flown revenue, and blocks deletion', async () => {
    // Reject imbalanced entry
    const imbalanced = await request(app)
      .post('/api/v1/ledger/entries')
      .set('Authorization', `Bearer ${mdToken}`)
      .set('Idempotency-Key', 'je-imbalanced-1')
      .send({
        description: 'Broken entry',
        sourceModule: 'BOOKING',
        lines: [
          { accountCode: '1010', debitINR: 10000, creditINR: 0 },
          { accountCode: '2100', debitINR: 0, creditINR: 9000 },
        ],
      });
    expect(imbalanced.status).toBe(400);

    // Post balanced ticket sale: Dr Cash 11,800 | Cr Deferred Ticket Revenue 10,000 | Cr Tax Payable 1,800
    const sale = await request(app)
      .post('/api/v1/ledger/entries')
      .set('Authorization', `Bearer ${mdToken}`)
      .set('Idempotency-Key', 'je-ticket-sale-001')
      .send({
        description: 'Ticket sale held as deferred revenue prior to flight',
        sourceModule: 'BOOKING',
        referenceId: 'BH-PNR-1001',
        lines: [
          { accountCode: '1010', debitINR: 11800, creditINR: 0 },
          { accountCode: '2100', debitINR: 0, creditINR: 10000 },
          { accountCode: '2200', debitINR: 0, creditINR: 1800 },
        ],
      });
    expect(sale.status).toBe(201);
    const entryNumber = sale.body.data.entryNumber;

    // Replay with same Idempotency-Key returns cached response without duplicate posting
    const replay = await request(app)
      .post('/api/v1/ledger/entries')
      .set('Authorization', `Bearer ${mdToken}`)
      .set('Idempotency-Key', 'je-ticket-sale-001')
      .send({
        description: 'Ticket sale held as deferred revenue prior to flight',
        sourceModule: 'BOOKING',
        referenceId: 'BH-PNR-1001',
        lines: [
          { accountCode: '1010', debitINR: 11800, creditINR: 0 },
          { accountCode: '2100', debitINR: 0, creditINR: 10000 },
          { accountCode: '2200', debitINR: 0, creditINR: 1800 },
        ],
      });
    expect(replay.status).toBe(201);
    expect(replay.headers['x-idempotency-replayed']).toBe('true');
    expect(replay.body.data.entryNumber).toBe(entryNumber);

    // Check trial balance shows deferred revenue = 10,000 and flown revenue = 0
    const tbBefore = await request(app).get('/api/v1/ledger/trial-balance').set('Authorization', `Bearer ${mdToken}`);
    expect(tbBefore.status).toBe(200);
    expect(tbBefore.body.data.balanced).toBe(true);
    expect(tbBefore.body.data.highlights.deferredTicketRevenueINR).toBe(10000);
    expect(tbBefore.body.data.highlights.flownPassengerRevenueINR).toBe(0);

    // Direct deletion must fail (immutable ledger)
    await expect(JournalEntry.deleteOne({ entryNumber })).rejects.toThrow(/immutable/i);

    // Reversal via linked entry balances back to 0
    const rev = await request(app)
      .post(`/api/v1/ledger/entries/${entryNumber}/reverse`)
      .set('Authorization', `Bearer ${mdToken}`)
      .set('Idempotency-Key', 'je-ticket-rev-001')
      .send({ reason: 'Ticket cancelled before departure' });
    expect(rev.status).toBe(201);
    expect(rev.body.data.reversalOfEntryNumber).toBe(entryNumber);

    const tbAfter = await request(app).get('/api/v1/ledger/trial-balance').set('Authorization', `Bearer ${mdToken}`);
    expect(tbAfter.body.data.balanced).toBe(true);
    expect(tbAfter.body.data.highlights.cashReceivedBalanceINR).toBe(0);
    expect(tbAfter.body.data.highlights.deferredTicketRevenueINR).toBe(0);
  });

  it('keeps simulation clock separate from wall clock and advances cleanly', async () => {
    const before = await request(app).get('/api/v1/sim-clock').set('Authorization', `Bearer ${mdToken}`);
    expect(before.status).toBe(200);
    expect(before.body.meta.dataLabel).toBe('SIMULATED');

    const adv = await request(app)
      .post('/api/v1/sim-clock/advance')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ unit: 'DAY', amount: 3 });
    expect(adv.status).toBe(200);
    const diffDays =
      (new Date(adv.body.data.simTime).getTime() - new Date(adv.body.data.previousSimTime).getTime()) / 86_400_000;
    expect(diffDays).toBe(3);
  });

  it('enforces immutable audit trail with linked corrections and exposes data sources & cost register', async () => {
    const auditList = await request(app).get('/api/v1/audit').set('Authorization', `Bearer ${mdToken}`);
    expect(auditList.status).toBe(200);
    expect(auditList.body.data.length).toBeGreaterThan(0);

    const firstId = auditList.body.data[0]._id;
    await expect(AuditEvent.deleteOne({ _id: firstId })).rejects.toThrow(/immutable/i);

    const correction = await request(app)
      .post(`/api/v1/audit/${firstId}/correct`)
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ reason: 'Clarified audit note for accounting review' });
    expect(correction.status).toBe(201);
    expect(correction.body.data.correctionOfId).toBe(firstId);

    const sources = await request(app).get('/api/v1/data-sources').set('Authorization', `Bearer ${mdToken}`);
    expect(sources.status).toBe(200);
    expect(sources.body.data.length).toBeGreaterThanOrEqual(4);

    const costs = await request(app).get('/api/v1/infrastructure-costs').set('Authorization', `Bearer ${mdToken}`);
    expect(costs.status).toBe(200);
    expect(costs.body.data.estimatedMonthlyTotalINR).toBeGreaterThan(0);
  });
});
