import { Router } from 'express';
import { z } from 'zod';
import { AutopilotState, DecisionInboxItem } from '../models/DecisionInbox';
import { FlightSchedule } from '../models/Commercial';
import { AircraftTail } from '../models/Airworthiness';
import { requireAuth, requireRoles, type AuthedRequest } from '../core/rbac';
import { wrapWithDataLabel } from '../core/dataEnvelope';
import { ensureAutopilotState, runAutonomousCycle } from '../core/autonomousSimEngine';
import { recordAuditEvent } from '../core/auditEngine';

export const autopilotRouter = Router();

autopilotRouter.get('/autopilot/status', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const state = await ensureAutopilotState();
  const pendingCount = await DecisionInboxItem.countDocuments({ status: 'PENDING' });
  res.json(wrapWithDataLabel({ state, pendingCount }, { dataLabel: 'SIMULATED', source: 'autonomous-ai-engine' }));
});

autopilotRouter.patch('/autopilot/toggle', requireAuth, requireRoles('MD'), async (req, res) => {
  const schema = z.object({ enabled: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide enabled boolean.' });
    return;
  }
  const state = await AutopilotState.findOneAndUpdate(
    { singletonKey: 'AUTOPILOT' },
    { enabled: parsed.data.enabled },
    { upsert: true, returnDocument: 'after' }
  );
  res.json(wrapWithDataLabel(state, { dataLabel: 'MANUAL', source: 'autonomous-ai-engine' }));
});

autopilotRouter.post('/autopilot/run-cycle', requireAuth, requireRoles('MD'), async (_req, res) => {
  const result = await runAutonomousCycle();
  res.json(wrapWithDataLabel(result, { dataLabel: 'SIMULATED', source: 'autonomous-ai-engine' }));
});

autopilotRouter.get('/inbox', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const items = await DecisionInboxItem.find().sort({ createdAt: -1 }).lean();
  res.json(wrapWithDataLabel(items, { dataLabel: 'ESTIMATED', source: 'md-decision-inbox' }));
});

autopilotRouter.post('/inbox/:inboxCode/decide', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({ decision: z.enum(['APPROVED', 'REJECTED']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
    return;
  }

  const item = await DecisionInboxItem.findOne({ inboxCode: String(req.params.inboxCode).toUpperCase() });
  if (!item) {
    res.status(404).json({ error: 'Decision inbox item not found.' });
    return;
  }
  if (item.status !== 'PENDING') {
    res.status(409).json({ error: `Item already decided (${item.status}).` });
    return;
  }

  item.status = parsed.data.decision;
  item.decidedByName = req.user!.fullName;
  item.decidedAt = new Date();
  await item.save();

  let executionResult = 'Rejected by MD — no action executed.';
  if (parsed.data.decision === 'APPROVED') {
    if (item.actionType === 'PUBLISH_ROUTE') {
      const p = item.actionPayload as {
        flightNumber: string;
        originIata: string;
        destinationIata: string;
        aircraftModel: string;
        seatsTotal: number;
        baseFareINR: number;
        durationHrs?: number;
      };
      const dep = new Date(Date.now() + 9 * 86_400_000);
      const arr = new Date(dep.getTime() + (p.durationHrs ?? 5) * 3_600_000);
      await FlightSchedule.updateOne(
        { flightNumber: p.flightNumber },
        {
          $setOnInsert: {
            flightNumber: p.flightNumber,
            originIata: p.originIata,
            destinationIata: p.destinationIata,
            departureUtc: dep,
            arrivalUtc: arr,
            aircraftRegistration: 'VT-BHA',
            aircraftModel: p.aircraftModel,
            seatsTotal: p.seatsTotal,
            seatsAvailable: p.seatsTotal,
            baseFareINR: p.baseFareINR,
            gstRatePct: 5,
            status: 'SCHEDULED',
            dataLabel: 'MANUAL',
          },
        },
        { upsert: true }
      );
      executionResult = `Published live route ${p.flightNumber} (${p.originIata} → ${p.destinationIata}) to Customer Web!`;
    } else if (item.actionType === 'LEASE_AIRCRAFT') {
      const p = item.actionPayload as { registration: string; modelCode: string; maintenanceReserveINR: number };
      await AircraftTail.updateOne(
        { registration: p.registration },
        {
          $setOnInsert: {
            registration: p.registration,
            modelCode: p.modelCode,
            totalFlightHours: 0,
            totalCycles: 0,
            ageYears: 0.1,
            nextInspectionDueAt: new Date(Date.now() + 180 * 86_400_000),
            maintenanceReserveINR: p.maintenanceReserveINR,
            engineHealthEstimate: { oilConsumptionStatus: 'NORMAL', vibrationTrend: 'STABLE', estimatedNextShopVisitHours: 20000, dataLabel: 'ESTIMATED' },
            defects: [],
            releaseRecords: [
              {
                releaseId: `REL-${p.registration}-01`,
                engineerName: 'Chief Engineer (Lease Delivery)',
                licenceNumber: 'DGCA-AME-DELIVERY',
                inspectionType: 'DAILY',
                validUntil: new Date(Date.now() + 7 * 86_400_000),
                signedAt: new Date(),
              },
            ],
            lifeLimitedParts: [],
            dataLabel: 'MANUAL',
          },
        },
        { upsert: true }
      );
      executionResult = `Leased and inducted ${p.modelCode} (${p.registration}) into Airworthiness fleet!`;
    }
  }

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'DECISION_INBOX',
    action: `INBOX_${parsed.data.decision}`,
    entityType: 'DecisionInboxItem',
    entityId: item.inboxCode,
    reason: executionResult,
    outcome: 'SUCCESS',
    dataLabel: 'MANUAL',
  });

  res.json(wrapWithDataLabel({ item, executionResult }, { dataLabel: 'MANUAL', source: 'md-decision-inbox' }));
});
