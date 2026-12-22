import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { seedPhase2Data } from '../core/seedPhase2';
import { seedPhase3Data } from '../core/seedPhase3';
import { createApp } from '../server';
import { HazardReport } from '../models/Safety';

const app = createApp();
let mdToken = '';
let pilotToken = '';

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await seedFoundationData();
  await seedPhase2Data();
  await seedPhase3Data();

  const mdLogin = await request(app).post('/api/v1/auth/login').send({
    email: env.mdInitialEmail,
    password: env.mdInitialPassword,
  });
  mdToken = mdLogin.body.token;

  await request(app)
    .post('/api/v1/auth/staff')
    .set('Authorization', `Bearer ${mdToken}`)
    .send({
      email: 'pilot.p3@bharatairlines.in',
      password: 'PilotPassword@123',
      fullName: 'Capt. Arjun Mehta',
      role: 'PILOT',
      licenceNumber: 'DGCA-ATPL-4410',
    });

  const pilotLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'pilot.p3@bharatairlines.in',
    password: 'PilotPassword@123',
  });
  pilotToken = pilotLogin.body.token;
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Phase 3 Safe Operations & Gate Tests', () => {
  it('stores immutable confidential SMS hazard reports and prevents deletion', async () => {
    const haz = await request(app)
      .post('/api/v1/sms/hazards')
      .set('Authorization', `Bearer ${pilotToken}`)
      .send({
        reportCode: 'HAZ-101',
        confidential: true,
        nonPunitiveRequested: true,
        stationOrRoute: 'DEL',
        category: 'GROUND_OPS',
        description: 'FOD observed near stand 12 during pushback.',
        severity: 4,
        likelihood: 3,
        riskOwner: 'Chief Safety Officer',
      });
    expect(haz.status).toBe(201);
    expect(haz.body.data.riskScore).toBe(12);
    expect(haz.body.data.reporterName).toBe('CONFIDENTIAL');

    await expect(HazardReport.deleteOne({ reportCode: 'HAZ-101' })).rejects.toThrow(/immutable/i);
  });

  it('blocks aircraft dispatch when a NO_GO defect exists and rejects unreferenced MEL deferrals', async () => {
    const okDispatch = await request(app)
      .post('/api/v1/airworthiness/VT-BHA/check-dispatch')
      .set('Authorization', `Bearer ${mdToken}`);
    expect(okDispatch.status).toBe(200);
    expect(okDispatch.body.data.dispatchAllowed).toBe(true);

    // Reject MEL deferral without approved operator document ref
    const badMel = await request(app)
      .post('/api/v1/airworthiness/VT-BHA/defects')
      .set('Authorization', `Bearer ${pilotToken}`)
      .send({
        defectCode: 'DEF-MEL-BAD',
        logType: 'TECH_LOG',
        description: 'Auxiliary sensor intermittent',
        severity: 'MEL_DEFERRED',
      });
    expect(badMel.status).toBe(400);

    // Log NO_GO defect -> dispatch must be blocked (409)
    await request(app)
      .post('/api/v1/airworthiness/VT-BHA/defects')
      .set('Authorization', `Bearer ${pilotToken}`)
      .send({
        defectCode: 'DEF-NOGO-1',
        logType: 'TECH_LOG',
        description: 'Hydraulic line leak on landing gear bay',
        severity: 'NO_GO',
      });

    const blockedDispatch = await request(app)
      .post('/api/v1/airworthiness/VT-BHA/check-dispatch')
      .set('Authorization', `Bearer ${mdToken}`);
    expect(blockedDispatch.status).toBe(409);
    expect(blockedDispatch.body.data.dispatchAllowed).toBe(false);
    expect(blockedDispatch.body.data.blockers[0]).toContain('NO_GO');
  });

  it('blocks crew roster approval on FDTL duty/rest or type-rating violations', async () => {
    const future = new Date(Date.now() + 180 * 86_400_000).toISOString();
    const badRoster = await request(app)
      .post('/api/v1/crew/rosters/check')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        rosterCode: 'RST-BAD-1',
        flightNumber: 'BH402',
        crewMemberName: 'Capt. Arjun Mehta',
        role: 'CAPTAIN',
        aircraftModel: 'B787-9',
        ratedModels: ['A320neo'],
        plannedDutyHours: 12,
        maxAllowedDutyHours: 10,
        restHoursBeforeDuty: 8,
        minRequiredRestHours: 12,
        medicalValidUntil: future,
        licenceValidUntil: future,
      });
    expect(badRoster.status).toBe(409);
    expect(badRoster.body.data.approved).toBe(false);
    expect(badRoster.body.data.violations.length).toBeGreaterThanOrEqual(3);

    const goodRoster = await request(app)
      .post('/api/v1/crew/rosters/check')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        rosterCode: 'RST-OK-1',
        flightNumber: 'BH402',
        crewMemberName: 'Capt. Arjun Mehta',
        role: 'CAPTAIN',
        aircraftModel: 'A320neo',
        ratedModels: ['A320neo'],
        plannedDutyHours: 7.5,
        maxAllowedDutyHours: 10,
        restHoursBeforeDuty: 14,
        minRequiredRestHours: 12,
        medicalValidUntil: future,
        licenceValidUntil: future,
      });
    expect(goodRoster.status).toBe(200);
    expect(goodRoster.body.data.approved).toBe(true);
  });

  it('enforces legal duty & MD escalation in disruption recovery and computes recovery score', async () => {
    const dis = await request(app)
      .post('/api/v1/disruptions')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({
        caseCode: 'DIS-201',
        flightNumber: 'BH402',
        eventType: 'DELAY',
        detectionSource: 'OCC_AUTO_MONITOR',
        confidencePct: 95,
        affectedPassengers: 162,
        missedConnections: 8,
        options: [
          {
            optionId: 'OPT-ILLEGAL',
            label: 'Cancel without compensation',
            actionType: 'REFUND',
            estimatedCostINR: 10_000,
            customerImpactScore: 10,
            legalDutyMet: false,
            operationalRisk: 'HIGH',
          },
          {
            optionId: 'OPT-CARE',
            label: 'Rebook + meal + hotel vouchers',
            actionType: 'HOTEL_AND_MEAL',
            estimatedCostINR: 420_000,
            customerImpactScore: 4,
            legalDutyMet: true,
            operationalRisk: 'LOW',
          },
        ],
      });
    expect(dis.status).toBe(201);

    const rejected = await request(app)
      .post('/api/v1/disruptions/DIS-201/select-option')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ optionId: 'OPT-ILLEGAL' });
    expect(rejected.status).toBe(409);

    const approved = await request(app)
      .post('/api/v1/disruptions/DIS-201/select-option')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ optionId: 'OPT-CARE' });
    expect(approved.status).toBe(200);

    const rec = await request(app)
      .post('/api/v1/disruptions/DIS-201/reconcile')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ reconciledCostINR: 410_000, resolutionHours: 3.5, customerFeedbackScore: 4.5 });
    expect(rec.status).toBe(200);
    expect(rec.body.data.status).toBe('RECONCILED');
    expect(rec.body.data.recoveryScore).toBeGreaterThan(50);
  });
});
