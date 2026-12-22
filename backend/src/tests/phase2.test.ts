import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { seedPhase2Data } from '../core/seedPhase2';
import { createApp } from '../server';
import { ReadinessItem } from '../models/Readiness';

const app = createApp();
let mdToken = '';
let engToken = '';

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await seedFoundationData();
  await seedPhase2Data();

  const mdLogin = await request(app).post('/api/v1/auth/login').send({
    email: env.mdInitialEmail,
    password: env.mdInitialPassword,
  });
  mdToken = mdLogin.body.token;

  await request(app)
    .post('/api/v1/auth/staff')
    .set('Authorization', `Bearer ${mdToken}`)
    .send({
      email: 'eng.p2@bharatairlines.in',
      password: 'EngineerPassword@123',
      fullName: 'Vikram Rao',
      role: 'ENGINEER',
      licenceNumber: 'DGCA-AME-2201',
    });

  const engLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'eng.p2@bharatairlines.in',
    password: 'EngineerPassword@123',
  });
  engToken = engLogin.body.token;
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Phase 2 Readiness & Gate Tests', () => {
  it('blocks Start Commercial Operations while mandatory AOC items are incomplete, unverified, or expired', async () => {
    const blocked = await request(app)
      .post('/api/v1/readiness/start-commercial-operations')
      .set('Authorization', `Bearer ${mdToken}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.gate.passed).toBe(false);
    expect(blocked.body.gate.blockers.length).toBeGreaterThanOrEqual(8);

    // Approve all items with verified evidence and future expiry
    const items = await ReadinessItem.find().lean();
    const futureExpiry = new Date(Date.now() + 365 * 86_400_000).toISOString();
    for (const item of items) {
      const upd = await request(app)
        .patch(`/api/v1/readiness/${item.itemCode}`)
        .set('Authorization', `Bearer ${mdToken}`)
        .send({
          status: 'APPROVED',
          evidenceFileRef: `vault://evidence/${item.itemCode}.pdf`,
          evidenceVerified: true,
          expiryDate: futureExpiry,
          note: 'Verified document uploaded.',
        });
      expect(upd.status).toBe(200);
    }

    // Now launch gate passes!
    const launched = await request(app)
      .post('/api/v1/readiness/start-commercial-operations')
      .set('Authorization', `Bearer ${mdToken}`);
    expect(launched.status).toBe(200);
    expect(launched.body.data.commercialOperationsStarted).toBe(true);
  });

  it('blocks slot checks without approved slot evidence and blocks unverified international routes', async () => {
    const slotCheck = await request(app)
      .post('/api/v1/stations/DEL/slots/check')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ season: 'S27', movementType: 'DEPARTURE', timeUtc: '02:30' });
    expect(slotCheck.status).toBe(200);
    expect(slotCheck.body.data.available).toBe(false);

    const routeBlocked = await request(app)
      .post('/api/v1/traffic-rights/DEL-DXB/check-launch')
      .set('Authorization', `Bearer ${mdToken}`);
    expect(routeBlocked.status).toBe(409);
    expect(routeBlocked.body.data.allowed).toBe(false);
    expect(routeBlocked.body.data.status).toBe('NOT_VERIFIED');

    // Approve full international traffic right + permits
    await request(app)
      .patch('/api/v1/traffic-rights/DEL-DXB')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        status: 'APPROVED',
        bilateralAgreementRef: 'IN-AE-ASA-2026',
        trafficRightsScope: '3rd/4th freedom',
        weeklyFrequencyLimit: 14,
        evidenceRef: 'vault://asa/in-ae.pdf',
        originSlotApproved: true,
        destinationSlotApproved: true,
        overflightPermitsApproved: true,
        landingPermitApproved: true,
        expiryDate: new Date(Date.now() + 365 * 86_400_000).toISOString(),
      });

    const routeAllowed = await request(app)
      .post('/api/v1/traffic-rights/DEL-DXB/check-launch')
      .set('Authorization', `Bearer ${mdToken}`);
    expect(routeAllowed.status).toBe(200);
    expect(routeAllowed.body.data.allowed).toBe(true);
  });

  it('enforces MD approval limit on large POs and validates 3-way match discrepancies', async () => {
    // Engineer creates large PO (> INR 500,000) -> forced to PENDING_MD_APPROVAL
    const largePo = await request(app)
      .post('/api/v1/procurement/purchase-orders')
      .set('Authorization', `Bearer ${engToken}`)
      .set('Idempotency-Key', 'po-large-1')
      .send({
        poNumber: 'PO-ENG-900',
        vendorCode: 'VND-PARTS-01',
        description: 'Brake assembly pair',
        quantityOrdered: 2,
        unitPriceINR: 1_000_000,
      });
    expect(largePo.status).toBe(201);
    expect(largePo.body.data.status).toBe('PENDING_MD_APPROVAL');
    expect(largePo.body.data.requiresMdApproval).toBe(true);

    // MD creates approved PO -> receive -> discrepancy hold -> exact match passes
    const mdPo = await request(app)
      .post('/api/v1/procurement/purchase-orders')
      .set('Authorization', `Bearer ${mdToken}`)
      .set('Idempotency-Key', 'po-md-1')
      .send({
        poNumber: 'PO-MD-101',
        vendorCode: 'VND-PARTS-01',
        description: 'Cabin filters batch',
        quantityOrdered: 5,
        unitPriceINR: 20_000,
      });
    expect(mdPo.status).toBe(201);
    expect(mdPo.body.data.status).toBe('APPROVED');

    const grn = await request(app)
      .post('/api/v1/procurement/purchase-orders/PO-MD-101/receive')
      .set('Authorization', `Bearer ${engToken}`)
      .send({ quantityReceived: 5, note: 'Inspected and accepted at bonded store.' });
    expect(grn.status).toBe(200);

    // Mismatched invoice triggers DISCREPANCY_HOLD (409)
    const badMatch = await request(app)
      .post('/api/v1/procurement/purchase-orders/PO-MD-101/three-way-match')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ invoiceNumber: 'INV-BAD', invoicedQuantity: 5, invoicedTotalINR: 120_000 });
    expect(badMatch.status).toBe(409);
    expect(badMatch.body.data.status).toBe('DISCREPANCY_HOLD');

    // Exact match passes
    const goodMatch = await request(app)
      .post('/api/v1/procurement/purchase-orders/PO-MD-101/three-way-match')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ invoiceNumber: 'INV-OK', invoicedQuantity: 5, invoicedTotalINR: 100_000 });
    expect(goodMatch.status).toBe(200);
    expect(goodMatch.body.data.status).toBe('MATCHED_READY_TO_PAY');
  });
});
