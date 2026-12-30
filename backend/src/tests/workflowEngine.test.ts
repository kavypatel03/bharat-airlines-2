import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { createApp } from '../server';
import { AutopilotState, DecisionInboxItem } from '../models/DecisionInbox';
import { AircraftTail } from '../models/Airworthiness';
import { FlightSchedule } from '../models/Commercial';
import { JournalEntry } from '../models/DoubleEntryLedger';
import { CrewMember, HiringJob, TrainingPlan } from '../models/CrewDuty';
import { WorkflowRun } from '../models/WorkflowRun';
import { computeTrialBalance } from '../core/doubleEntryEngine';
import { executeWorkflowForDecision } from '../core/workflowEngine';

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
  await WorkflowRun.deleteMany({});
  await AircraftTail.deleteMany({});
  await FlightSchedule.deleteMany({});
  await TrainingPlan.deleteMany({});
  await HiringJob.deleteMany({});
  await CrewMember.deleteMany({});
  await AutopilotState.deleteMany({});
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Step 1A Workflow Engine', () => {
  it('runs 7-step cascade on A350-900 lease approval, blocks crew gap honestly, and keeps ledger balanced', async () => {
    await DecisionInboxItem.create({
      inboxCode: 'INB-LEASE-A350',
      title: 'Lease Airbus A350-900 (VT-BHX)',
      department: 'FLEET',
      raisedByAgent: 'Fleet Agent',
      urgency: 'HIGH',
      summary: 'Lease wide-body A350-900 for long-haul expansion.',
      recommendation: 'Approve lease induction.',
      actionType: 'LEASE_AIRCRAFT',
      actionPayload: {
        registration: 'VT-BHX',
        modelCode: 'A350-900',
        baseAirportIata: 'DEL',
        monthlyLeaseINR: 28_000_000,
        maintenanceReserveINR: 30_000_000,
        seatsTotal: 300,
        originIata: 'DEL',
        destinationIata: 'CDG',
        flightNumber: 'BH605',
        durationHrs: 8.75,
        baseFareINR: 42000,
      },
      status: 'PENDING',
    });

    const res = await request(app)
      .post('/api/v1/inbox/INB-LEASE-A350/decide')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ decision: 'APPROVED' });

    expect(res.status).toBe(200);
    const run = res.body.data.workflowRun;
    expect(run).toBeTruthy();
    expect(run.runId).toBe('WF-INB-LEASE-A350');
    expect(run.overallStatus).toBe('COMPLETED_WITH_BLOCKERS');
    expect(run.steps.length).toBe(7);

    // Every step is DONE or BLOCKED with a non-empty message
    for (const s of run.steps) {
      expect(['DONE', 'BLOCKED']).toContain(s.status);
      expect(s.message.length).toBeGreaterThan(5);
    }

    // Aircraft created with ownership LEASED and status READY
    const tail = await AircraftTail.findOne({ registration: 'VT-BHX' }).lean();
    expect(tail).toBeTruthy();
    expect(tail!.ownership).toBe('LEASED');
    expect(tail!.operationalStatus).toBe('READY');
    expect(tail!.monthlyLeaseINR).toBe(28_000_000);

    // Balanced double-entry ledger contains lease entry
    const leaseJe = await JournalEntry.findOne({ referenceId: 'WF-INB-LEASE-A350' }).lean();
    expect(leaseJe).toBeTruthy();
    expect(leaseJe!.totalDebitINR).toBe(leaseJe!.totalCreditINR);
    const tb = await computeTrialBalance();
    expect(tb.balanced).toBe(true);

    // 14 paired outbound + return rotations = 28 FlightSchedule rows using the NEW registration (never VT-BHA) with fare buckets
    const flights = await FlightSchedule.find({ workflowRunId: 'WF-INB-LEASE-A350' }).sort({ departureUtc: 1 }).lean();
    expect(flights.length).toBe(28);
    const outbound = flights.filter((f) => f.originIata === 'DEL' && f.destinationIata === 'CDG');
    const inbound = flights.filter((f) => f.originIata === 'CDG' && f.destinationIata === 'DEL');
    expect(outbound.length).toBe(14);
    expect(inbound.length).toBe(14);
    for (let i = 0; i < 14; i++) {
      expect(inbound[i].flightNumber).toBe('BH606');
      expect(inbound[i].aircraftRegistration).toBe('VT-BHX');
      const turnaroundMs = new Date(inbound[i].departureUtc).getTime() - new Date(outbound[i].arrivalUtc).getTime();
      expect(turnaroundMs).toBeGreaterThanOrEqual(90 * 60_000);
      if (i > 0) {
        expect(new Date(outbound[i].departureUtc).getTime()).toBeGreaterThan(new Date(inbound[i - 1].arrivalUtc).getTime());
      }
    }
    for (const f of flights) {
      expect(f.aircraftRegistration).toBe('VT-BHX');
      expect(f.aircraftRegistration).not.toBe('VT-BHA');
      expect(f.waitingForCrew).toBe(true);
      expect(f.slotChecked).toBe(true);
      expect(f.fareBuckets?.length).toBeGreaterThanOrEqual(4);
    }

    // Crew step is BLOCKED with TrainingPlan, HiringJob, and MD update
    const crewStep = run.steps.find((s: { name: string }) => s.name === 'crew');
    expect(crewStep.status).toBe('BLOCKED');
    expect(crewStep.message).toContain('A350-900');

    expect(await TrainingPlan.countDocuments({ triggerWorkflowRunId: 'WF-INB-LEASE-A350' })).toBe(1);
    expect(await HiringJob.countDocuments({ triggerWorkflowRunId: 'WF-INB-LEASE-A350' })).toBe(3);

    const state = await AutopilotState.findOne({ singletonKey: 'AUTOPILOT' }).lean();
    expect(state?.mdUpdates?.some((u) => u.severity === 'BLOCKED' && u.workflowRunId === 'WF-INB-LEASE-A350')).toBe(true);

    // GET /workflows and GET /workflows/:runId return the run
    const listRes = await request(app).get('/api/v1/workflows').set('Authorization', `Bearer ${mdToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((r: { runId: string }) => r.runId === 'WF-INB-LEASE-A350')).toBe(true);

    const oneRes = await request(app).get('/api/v1/workflows/WF-INB-LEASE-A350').set('Authorization', `Bearer ${mdToken}`);
    expect(oneRes.status).toBe(200);
    expect(oneRes.body.data.steps.length).toBe(7);
  });

  it('is idempotent: re-running workflow twice creates no duplicate aircraft, ledger entries, flights, or training plans', async () => {
    const item = await DecisionInboxItem.create({
      inboxCode: 'INB-IDEMP-01',
      title: 'Purchase B787-9 (VT-BHY)',
      department: 'FLEET',
      raisedByAgent: 'Fleet Agent',
      summary: 'Purchase B787-9 wide-body for Singapore route.',
      recommendation: 'Approve purchase.',
      actionType: 'PURCHASE_AIRCRAFT',
      actionPayload: {
        registration: 'VT-BHY',
        modelCode: 'B787-9',
        baseAirportIata: 'DEL',
        purchasePriceINR: 900_000_000,
        loanFunded: true,
        originIata: 'DEL',
        destinationIata: 'SIN',
        flightNumber: 'BH501',
      },
      status: 'APPROVED',
    });

    const actor = { role: 'MD', fullName: 'Managing Director' };
    await executeWorkflowForDecision(item, actor);
    await executeWorkflowForDecision(item, actor);

    expect(await AircraftTail.countDocuments({ registration: 'VT-BHY' })).toBe(1);
    expect(await JournalEntry.countDocuments({ referenceId: 'WF-INB-IDEMP-01' })).toBe(1);
    expect(await FlightSchedule.countDocuments({ workflowRunId: 'WF-INB-IDEMP-01' })).toBe(28);
    expect(await TrainingPlan.countDocuments({ triggerWorkflowRunId: 'WF-INB-IDEMP-01' })).toBe(1);

    const je = await JournalEntry.findOne({ referenceId: 'WF-INB-IDEMP-01' }).lean();
    expect(je?.lines.some((l) => l.accountCode === '2500' && l.creditINR === 900_000_000)).toBe(true);
  });

  it('rejection changes nothing in fleet, ledger, or schedules', async () => {
    const jeBefore = await JournalEntry.countDocuments();
    await DecisionInboxItem.create({
      inboxCode: 'INB-REJ-01',
      title: 'Lease A350-900 (Rejected)',
      department: 'FLEET',
      raisedByAgent: 'Fleet Agent',
      summary: 'Lease A350-900 proposal to be rejected.',
      recommendation: 'Review lease terms.',
      actionType: 'LEASE_AIRCRAFT',
      actionPayload: { registration: 'VT-BHZ', modelCode: 'A350-900' },
      status: 'PENDING',
    });

    const res = await request(app)
      .post('/api/v1/inbox/INB-REJ-01/decide')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ decision: 'REJECTED' });

    expect(res.status).toBe(200);
    expect(res.body.data.item.status).toBe('REJECTED');
    expect(await AircraftTail.countDocuments()).toBe(0);
    expect(await JournalEntry.countDocuments()).toBe(jeBefore);
    expect(await FlightSchedule.countDocuments()).toBe(0);
    expect(await WorkflowRun.countDocuments()).toBe(0);
  });

  it('blocks PUBLISH_ROUTE when no READY aircraft exists and keeps route as IDEA with zero flights', async () => {
    await DecisionInboxItem.create({
      inboxCode: 'INB-ROUTE-IDEA',
      title: 'Publish DEL-SYD',
      department: 'ROUTES',
      raisedByAgent: 'Network Agent',
      summary: 'Publish DEL-SYD route proposal.',
      recommendation: 'Assign wide-body aircraft.',
      actionType: 'PUBLISH_ROUTE',
      actionPayload: {
        flightNumber: 'BH701',
        originIata: 'DEL',
        destinationIata: 'SYD',
        aircraftModel: 'B787-9',
        baseFareINR: 54000,
      },
      status: 'PENDING',
    });

    const res = await request(app)
      .post('/api/v1/inbox/INB-ROUTE-IDEA/decide')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ decision: 'APPROVED' });

    expect(res.status).toBe(200);
    const run = res.body.data.workflowRun;
    expect(run.overallStatus).toBe('COMPLETED_WITH_BLOCKERS');
    expect(run.routeIdeaCode).toBe('DEL-SYD');
    expect(run.steps.find((s: { name: string }) => s.name === 'fleet_check').status).toBe('BLOCKED');
    expect(await FlightSchedule.countDocuments()).toBe(0);
  });

  it('publishes route with a free READY aircraft and creates 14 days of flights with fare buckets', async () => {
    await AircraftTail.create({
      registration: 'VT-RDY',
      modelCode: 'B787-9',
      ownership: 'LEASED',
      operationalStatus: 'READY',
      baseAirportIata: 'DEL',
      nextInspectionDueAt: new Date(Date.now() + 180 * 86_400_000),
      defects: [],
      releaseRecords: [],
      lifeLimitedParts: [],
    });

    const future = new Date(Date.now() + 365 * 86_400_000);
    await CrewMember.insertMany([
      { employeeCode: 'CAP-01', fullName: 'Capt. Rao', role: 'CAPTAIN', baseAirportIata: 'DEL', ratedModels: ['B787-9'], active: true, medicalValidUntil: future, licenceValidUntil: future },
      { employeeCode: 'FO-01', fullName: 'FO. Nair', role: 'FIRST_OFFICER', baseAirportIata: 'DEL', ratedModels: ['B787-9'], active: true, medicalValidUntil: future, licenceValidUntil: future },
      { employeeCode: 'CC-01', fullName: 'CC. Patel', role: 'CABIN_CREW', baseAirportIata: 'DEL', ratedModels: ['B787-9'], active: true, medicalValidUntil: future, licenceValidUntil: future },
    ]);

    await DecisionInboxItem.create({
      inboxCode: 'INB-ROUTE-GO',
      title: 'Publish DEL-DXB',
      department: 'ROUTES',
      raisedByAgent: 'Network Agent',
      summary: 'Publish DEL-DXB route proposal.',
      recommendation: 'Assign ready B787-9 aircraft.',
      actionType: 'PUBLISH_ROUTE',
      actionPayload: {
        flightNumber: 'BH408',
        originIata: 'DEL',
        destinationIata: 'DXB',
        aircraftModel: 'B787-9',
        seatsTotal: 280,
        baseFareINR: 15000,
        durationHrs: 3.8,
      },
      status: 'PENDING',
    });

    const res = await request(app)
      .post('/api/v1/inbox/INB-ROUTE-GO/decide')
      .set('Authorization', `Bearer ${mdToken}`)
      .send({ decision: 'APPROVED' });

    expect(res.status).toBe(200);
    const run = res.body.data.workflowRun;
    expect(run.overallStatus).toBe('COMPLETED');
    const flights = await FlightSchedule.find({ workflowRunId: 'WF-INB-ROUTE-GO' }).sort({ departureUtc: 1 }).lean();
    expect(flights.length).toBe(28);
    expect(flights.filter((f) => f.originIata === 'DEL' && f.destinationIata === 'DXB').length).toBe(14);
    expect(flights.filter((f) => f.originIata === 'DXB' && f.destinationIata === 'DEL').length).toBe(14);
    expect(flights[0].aircraftRegistration).toBe('VT-RDY');
    expect(flights[0].waitingForCrew).toBe(false);
    expect(flights[0].fareBuckets?.length).toBe(5);
  });
});
