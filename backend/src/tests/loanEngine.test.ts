import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { createApp } from '../server';
import { Loan } from '../models/Loan';
import { AutopilotState } from '../models/DecisionInbox';
import { SimulationClock } from '../models/SimulationClock';
import { computeTrialBalance, postJournalEntry } from '../core/doubleEntryEngine';
import {
  buildRepaymentSchedule,
  calculateMonthlyEmiINR,
  disburseLoan,
  processDueEmis,
} from '../core/loanEngine';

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

  // Seed initial equity cash so loans can be scored & serviced cleanly
  await postJournalEntry({
    simDate: new Date('2027-01-01T00:00:00.000Z'),
    description: 'Founder equity capital injection',
    sourceModule: 'EQUITY',
    lines: [
      { accountCode: '1010', debitINR: 5_000_000, creditINR: 0 },
      { accountCode: '3010', debitINR: 0, creditINR: 5_000_000 },
    ],
    postedByRole: 'MD',
    postedByName: 'Managing Director',
    dataLabel: 'MANUAL',
  });
});

beforeEach(async () => {
  await Loan.deleteMany({});
  await AutopilotState.deleteMany({});
  await SimulationClock.findOneAndUpdate(
    { singletonKey: 'GLOBAL_CLOCK' },
    { $set: { simTime: new Date('2027-01-01T00:00:00.000Z') } },
    { upsert: true, returnDocument: 'after' }
  );
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Step 4 Loans, EMI & Finance History', () => {
  it('calculates EMI exact to the rupee and schedule principals sum exactly to principal', () => {
    const emi = calculateMonthlyEmiINR(1_000_000, 12, 12);
    expect(emi).toBe(88849);

    const { schedule } = buildRepaymentSchedule({
      principalINR: 1_000_000,
      annualRatePct: 12,
      tenureMonths: 12,
      startDate: new Date('2027-01-01T00:00:00.000Z'),
    });

    expect(schedule.length).toBe(12);
    const totalPrincipal = schedule.reduce((s, r) => s + r.principalINR, 0);
    expect(totalPrincipal).toBe(1_000_000);
    expect(schedule[schedule.length - 1].balanceAfterINR).toBe(0);
  });

  it('applies via Bank Agent, accepts offer, posts 3 EMIs over 3 months, and keeps trial balance balanced', async () => {
    const applyRes = await request(app)
      .post('/api/v1/finance/loans/apply')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        purpose: 'Ground equipment & spare engines',
        amountINR: 1_200_000,
        tenureMonths: 12,
        collateralDescription: 'Spare avionics reserve',
        collateralValueINR: 2_000_000,
      });

    expect(applyRes.status).toBe(201);
    const loanCode = applyRes.body.data.loanCode;
    expect(['APPROVED', 'APPROVED_WITH_HIGHER_RATE']).toContain(applyRes.body.data.status);

    const acceptRes = await request(app)
      .post(`/api/v1/finance/loans/${loanCode}/accept`)
      .set('Authorization', `Bearer ${mdToken}`)
      .send({});
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.status).toBe('ACTIVE');
    expect(acceptRes.body.data.repaymentSchedule.length).toBe(12);

    // Advance 3 months and process due EMIs
    const threeMonthsLater = new Date('2027-04-02T00:00:00.000Z');
    const result = await processDueEmis(threeMonthsLater);
    expect(result.paid).toBe(3);
    expect(result.missed).toBe(0);

    const tb = await computeTrialBalance();
    expect(tb.balanced).toBe(true);
  });

  it('marks EMI as MISSED with penalty and MD alert when cash is too low', async () => {
    // Drain cash below EMI
    const tbBefore = await computeTrialBalance();
    const drain = tbBefore.highlights.cashReceivedBalanceINR;
    await postJournalEntry({
      simDate: new Date('2027-01-01T00:00:00.000Z'),
      description: 'Large fuel settlement',
      sourceModule: 'FUEL',
      lines: [
        { accountCode: '5010', debitINR: drain, creditINR: 0 },
        { accountCode: '1010', debitINR: 0, creditINR: drain },
      ],
      postedByRole: 'SYSTEM',
      postedByName: 'Test Harness',
      dataLabel: 'SIMULATED',
    });

    const loan = await Loan.create({
      loanCode: 'LN-MISS01',
      bankName: 'State Aviation Finance Bank',
      purpose: 'Low cash test loan',
      amountINR: 500_000,
      tenureMonths: 6,
      annualRatePct: 12,
      collateralDescription: 'Test collateral',
      collateralValueINR: 600_000,
      status: 'APPROVED',
      appliedByName: 'MD',
    });

    await disburseLoan({
      loanCode: loan.loanCode,
      acceptedByName: 'MD',
      simDate: new Date('2027-01-01T00:00:00.000Z'),
    });

    // Drain the disbursed cash so EMI #1 cannot be paid
    const tbAfter = await computeTrialBalance();
    const drain2 = tbAfter.highlights.cashReceivedBalanceINR;
    await postJournalEntry({
      simDate: new Date('2027-01-10T00:00:00.000Z'),
      description: 'Emergency aircraft deposit',
      sourceModule: 'FLEET',
      lines: [
        { accountCode: '1300', debitINR: drain2, creditINR: 0 },
        { accountCode: '1010', debitINR: 0, creditINR: drain2 },
      ],
      postedByRole: 'SYSTEM',
      postedByName: 'Test Harness',
      dataLabel: 'SIMULATED',
    });

    const emiRes = await processDueEmis(new Date('2027-02-05T00:00:00.000Z'));
    expect(emiRes.missed).toBe(1);

    const updated = await Loan.findOne({ loanCode: 'LN-MISS01' }).lean();
    expect(updated?.repaymentSchedule[0].status).toBe('MISSED');
    expect(updated?.totalPenaltiesINR).toBeGreaterThan(0);

    const state = await AutopilotState.findOne({ singletonKey: 'AUTOPILOT' }).lean();
    expect(state?.mdUpdates.some((u) => u.title.includes('MISSED EMI'))).toBe(true);
  });

  it('CSV export total equals the screen JSON total', async () => {
    const jsonRes = await request(app).get('/api/v1/finance/history').set('Authorization', `Bearer ${mdToken}`);
    expect(jsonRes.status).toBe(200);
    const jsonTotalDebit = jsonRes.body.data.totalDebitINR;

    const csvRes = await request(app).get('/api/v1/finance/history.csv').set('Authorization', `Bearer ${mdToken}`);
    expect(csvRes.status).toBe(200);
    const lines = csvRes.text.trim().split('\n').slice(1);
    const csvDebitSum = lines.reduce((sum, line) => {
      const match = line.match(/,(\d+(?:\.\d+)?),(\d+(?:\.\d+)?),"[^"]*"$/);
      return sum + (match ? Number(match[1]) : 0);
    }, 0);
    expect(Math.round(csvDebitSum * 100) / 100).toBe(jsonTotalDebit);
  });
});
