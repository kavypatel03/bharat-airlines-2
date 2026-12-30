import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { createApp } from '../server';
import { DecisionInboxItem } from '../models/DecisionInbox';
import { BusTrip } from '../models/CustomerCore';
import { SimulationClock } from '../models/SimulationClock';
import { computeTrialBalance, postJournalEntry } from '../core/doubleEntryEngine';
import { processDueEmis } from '../core/loanEngine';

const app = createApp();

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await seedFoundationData();
  await SimulationClock.findOneAndUpdate(
    { singletonKey: 'GLOBAL_CLOCK' },
    { $set: { simTime: new Date('2027-01-01T00:00:00.000Z'), mode: 'FAST_FORWARD', speedMultiplier: 60 } },
    { upsert: true, returnDocument: 'after' }
  );
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Step 9 Full End-to-End Story', () => {
  it('runs the full airline story: equity -> loan -> lease cascade -> customer booking -> live map -> EMI -> briefing', async () => {
    // 1. MD login
    const login = await request(app).post('/api/v1/auth/login').send({
      email: env.mdInitialEmail,
      password: env.mdInitialPassword,
    });
    expect(login.status).toBe(200);
    const mdToken = login.body.token;

    // 2. Seed initial equity so lease deposit & loan EMIs are funded
    await postJournalEntry({
      simDate: new Date('2027-01-01T00:00:00.000Z'),
      description: 'Founder equity capital for E2E launch',
      sourceModule: 'EQUITY',
      lines: [
        { accountCode: '1010', debitINR: 80_000_000, creditINR: 0 },
        { accountCode: '3010', debitINR: 0, creditINR: 80_000_000 },
      ],
      postedByRole: 'MD',
      postedByName: 'Managing Director',
      dataLabel: 'MANUAL',
    });

    // 3. Loan application -> Bank Agent -> Accept offer
    const loanApply = await request(app)
      .post('/api/v1/finance/loans/apply')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        purpose: 'Route launch working capital',
        amountINR: 5_000_000,
        tenureMonths: 12,
        collateralDescription: 'Aviation lease deposit',
        collateralValueINR: 8_000_000,
      });
    expect(loanApply.status).toBe(201);
    const loanCode = loanApply.body.data.loanCode;

    const loanAccept = await request(app)
      .post(`/api/v1/finance/loans/${loanCode}/accept`)
      .set('Authorization', `Bearer ${mdToken}`)
      .send({});
    expect(loanAccept.status).toBe(200);
    expect(loanAccept.body.data.status).toBe('ACTIVE');

    // 4. Approve A350-900 lease -> 7-step workflow cascade
    await DecisionInboxItem.create({
      inboxCode: 'INB-E2E-LEASE',
      title: 'Lease A350-900 (VT-E2E)',
      department: 'FLEET',
      raisedByAgent: 'Fleet Agent',
      summary: 'Launch DEL-SIN long-haul service.',
      recommendation: 'Approve lease.',
      actionType: 'LEASE_AIRCRAFT',
      actionPayload: {
        registration: 'VT-E2E',
        modelCode: 'A350-900',
        baseAirportIata: 'DEL',
        monthlyLeaseINR: 28_000_000,
        maintenanceReserveINR: 30_000_000,
        originIata: 'DEL',
        destinationIata: 'SIN',
        flightNumber: 'BH599',
        durationHrs: 5.5,
        baseFareINR: 18500,
      },
      status: 'PENDING',
    });

    const decide = await request(app)
      .post('/api/v1/inbox/INB-E2E-LEASE/decide')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ decision: 'APPROVED' });
    expect(decide.status).toBe(200);
    expect(decide.body.data.workflowRun.steps.length).toBe(7);

    // 5. Verify aircraft appears in Fleet Board with local photo
    const fleet = await request(app).get('/api/v1/fleet/aircraft').set('Authorization', `Bearer ${mdToken}`);
    expect(fleet.status).toBe(200);
    const e2eTail = fleet.body.data.aircraft.find((a: { registration: string }) => a.registration === 'VT-E2E');
    expect(e2eTail).toBeTruthy();
    expect(e2eTail.photoUrl).toBe('/aircraft/a350-900.jpg');

    // 6. Flights visible on live tracking endpoint
    const live = await request(app).get('/api/v1/flights/live').set('Authorization', `Bearer ${mdToken}`);
    expect(live.status).toBe(200);
    expect(live.body.data.flights.some((f: { flightNumber: string }) => f.flightNumber === 'BH599')).toBe(true);

    // 7. Customer books shared bus seat
    await BusTrip.create({
      tripCode: 'BUS-E2E-1',
      cityIata: 'DEL',
      routeLabel: 'DEL T3 -> Aerocity',
      capacity: 10,
      bookedSeats: 0,
      basePricePerSeatINR: 500,
      minPricePerSeatINR: 250,
    });
    const groundBook = await request(app).post('/api/v1/public/ground/book').send({
      serviceType: 'SHARED_BUS',
      cityIata: 'DEL',
      tripCode: 'BUS-E2E-1',
      customerEmail: 'guest@example.com',
      seats: 2,
    });
    expect(groundBook.status).toBe(201);

    // 8. Advance 1 month -> EMI posts cleanly and trial balance remains balanced
    const emiResult = await processDueEmis(new Date('2027-02-02T00:00:00.000Z'));
    expect(emiResult.paid).toBe(1);
    expect(emiResult.missed).toBe(0);
    const tb = await computeTrialBalance();
    expect(tb.balanced).toBe(true);

    // 9. Executive Assistant briefing reflects live database facts
    const briefing = await request(app).get('/api/v1/assistant/briefing').set('Authorization', `Bearer ${mdToken}`);
    expect(briefing.status).toBe(200);
    expect(briefing.body.data.fleet.total).toBe(1);
    expect(briefing.body.data.cash.totalOutstandingDebtINR).toBeGreaterThan(0);
    expect(briefing.body.data.spokenText).toContain('Fleet: 1 aircraft');
  });
});
