import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { seedPhase5and6Data } from '../core/seedPhase5and6';
import { createApp } from '../server';

const app = createApp();
let mdToken = '';

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await seedFoundationData();
  await seedPhase5and6Data();

  const mdLogin = await request(app).post('/api/v1/auth/login').send({
    email: env.mdInitialEmail,
    password: env.mdInitialPassword,
  });
  mdToken = mdLogin.body.token;
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Phase 5 & 6 Tests', () => {
  it('blocks dangerous goods cargo without declaration and trained human review', async () => {
    const blocked = await request(app)
      .post('/api/v1/cargo/bookings')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        awbNumber: 'AWB-DG-001',
        flightNumber: 'BH402',
        routeCode: 'DEL-DXB',
        shipperName: 'ChemCorp',
        consigneeName: 'GulfLab',
        category: 'DANGEROUS_GOODS',
        commodityDescription: 'Lithium ion batteries',
        actualWeightKg: 120,
        volumeCbm: 0.5,
        revenueINR: 45000,
        availableBellyCapacityKg: 1500,
        dgDeclarationOnFile: false,
      });
    expect(blocked.status).toBe(409);
    expect(blocked.body.data.accepted).toBe(false);
    expect(blocked.body.data.rejectionReasons.length).toBeGreaterThanOrEqual(2);

    const accepted = await request(app)
      .post('/api/v1/cargo/bookings')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        awbNumber: 'AWB-DG-002',
        flightNumber: 'BH402',
        routeCode: 'DEL-DXB',
        shipperName: 'ChemCorp',
        consigneeName: 'GulfLab',
        category: 'DANGEROUS_GOODS',
        commodityDescription: 'Lithium ion batteries',
        actualWeightKg: 120,
        volumeCbm: 1.0,
        revenueINR: 45000,
        availableBellyCapacityKg: 1500,
        dgDeclarationOnFile: true,
        trainedStaffReviewerName: 'DG Certified Inspector R. Iyer',
      });
    expect(accepted.status).toBe(201);
    expect(accepted.body.data.chargeableWeightKg).toBe(167);
  });

  it('scores competitors with MD-chosen weights and marks missing data Not available', async () => {
    const list = await request(app).get('/api/v1/competitors').set('Authorization', `Bearer ${mdToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data.find((c: { carrierCode: string }) => c.carrierCode === 'EK').displayMetrics.priceScore).toBe('Not available');

    const score = await request(app)
      .post('/api/v1/competitors/score')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ weights: { serviceScore: 2, seatProductScore: 1 } });
    expect(score.status).toBe(200);
    expect(score.body.data.length).toBeGreaterThanOrEqual(3);
  });

  it('blocks SAF claims without supplier evidence and separates offsets from CO2', async () => {
    const blocked = await request(app)
      .post('/api/v1/sustainability/emissions')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ flightNumber: 'BH402', routeCode: 'DEL-DXB', fuelBurnKg: 5000, safClaimedPct: 10 });
    expect(blocked.status).toBe(409);

    const ok = await request(app)
      .post('/api/v1/sustainability/emissions')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        flightNumber: 'BH402',
        routeCode: 'DEL-DXB',
        fuelBurnKg: 5000,
        passengerSharePct: 80,
        safClaimedPct: 10,
        safEvidenceRef: 'vault://saf/cert-2027-01.pdf',
        offsetPurchasedKg: 2000,
      });
    expect(ok.status).toBe(201);
    expect(ok.body.data.totalCo2Kg).toBe(15800);
    expect(ok.body.data.passengerCo2Kg).toBe(12640);
    expect(ok.body.data.cargoCo2Kg).toBe(3160);
    expect(ok.body.data.offsetPurchasedKg).toBe(2000);
  });

  it('exposes documented KPI library and enforces AI governance & hallucination controls', async () => {
    const kpis = await request(app).get('/api/v1/kpis/library').set('Authorization', `Bearer ${mdToken}`);
    expect(kpis.status).toBe(200);
    expect(kpis.body.data.some((k: { key: string }) => k.key === 'RASK')).toBe(true);
    expect(kpis.body.data.some((k: { key: string }) => k.key === 'CASK_EX_FUEL')).toBe(true);

    const hallucinationBlock = await request(app)
      .post('/api/v1/ai-governance/AI-CFO/action-check')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ requestedAction: 'QUOTE_LIVE_PRICE', hasVerifiedData: false });
    expect(hallucinationBlock.status).toBe(409);
    expect(hallucinationBlock.body.response).toBe('I do not have verified data');

    const safetyBlock = await request(app)
      .post('/api/v1/ai-governance/AI-DISPATCH/action-check')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ requestedAction: 'SAFETY_RELEASE', hasVerifiedData: true });
    expect(safetyBlock.status).toBe(403);
  });
});
