import { Router } from 'express';
import { z } from 'zod';
import { AutopilotState, DecisionInboxItem } from '../models/DecisionInbox';
import { WorkflowRun } from '../models/WorkflowRun';
import { ApprovalPolicy, ensureApprovalPolicy } from '../models/ApprovalPolicy';
import { requireAuth, requireRoles, type AuthedRequest } from '../core/rbac';
import { wrapWithDataLabel } from '../core/dataEnvelope';
import { ensureAutopilotState, runAutonomousCycle } from '../core/autonomousSimEngine';
import { recordAuditEvent } from '../core/auditEngine';
import { executeWorkflowForDecision } from '../core/workflowEngine';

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
  let workflowRun = null;

  if (parsed.data.decision === 'APPROVED') {
    const result = await executeWorkflowForDecision(item, {
      userId: req.user!.userId,
      role: req.user!.role,
      fullName: req.user!.fullName,
    });
    workflowRun = result.workflowRun;
    executionResult = result.executionResult;
    item.workflowRunId = workflowRun.runId;
    await item.save();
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
    outcome: workflowRun?.overallStatus === 'COMPLETED_WITH_BLOCKERS' ? 'BLOCKED' : 'SUCCESS',
    dataLabel: 'MANUAL',
  });

  res.json(
    wrapWithDataLabel(
      { item, workflowRun, executionResult },
      { dataLabel: 'MANUAL', source: 'md-decision-inbox' }
    )
  );
});

autopilotRouter.get('/workflows', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const runs = await WorkflowRun.find().sort({ createdAt: -1 }).lean();
  res.json(wrapWithDataLabel(runs, { dataLabel: 'MANUAL', source: 'workflow-engine' }));
});

autopilotRouter.get('/workflows/:runId', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (req, res) => {
  const run = await WorkflowRun.findOne({ runId: String(req.params.runId).toUpperCase() }).lean();
  if (!run) {
    res.status(404).json({ error: 'Workflow run not found.' });
    return;
  }
  res.json(wrapWithDataLabel(run, { dataLabel: 'MANUAL', source: 'workflow-engine' }));
});

autopilotRouter.get('/approval-policy', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const policy = await ensureApprovalPolicy();
  res.json(wrapWithDataLabel(policy, { dataLabel: 'MANUAL', source: 'approval-policy' }));
});

autopilotRouter.patch('/approval-policy', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    requireMdForAircraftBuyLeaseSell: z.boolean().optional(),
    requireMdForLoans: z.boolean().optional(),
    requireMdForNewIntlRouteOrHub: z.boolean().optional(),
    requireMdForPriceStrategyChange: z.boolean().optional(),
    requireMdForComplianceFlagged: z.boolean().optional(),
    contractValueLimitINR: z.number().min(0).optional(),
    expenseLimitINR: z.number().min(0).optional(),
    hiringPlanHeadcountLimit: z.number().int().min(1).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid approval policy fields.', details: parsed.error.flatten() });
    return;
  }

  await ensureApprovalPolicy();
  const updated = await ApprovalPolicy.findOneAndUpdate(
    { singletonKey: 'DEFAULT' },
    { $set: { ...parsed.data, updatedByName: req.user!.fullName } },
    { returnDocument: 'after' }
  );

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'APPROVAL_POLICY',
    action: 'POLICY_UPDATED',
    entityType: 'ApprovalPolicy',
    entityId: 'DEFAULT',
    reason: 'MD updated autonomous approval thresholds.',
    outcome: 'SUCCESS',
    details: parsed.data as Record<string, unknown>,
    dataLabel: 'MANUAL',
  });

  res.json(wrapWithDataLabel(updated, { dataLabel: 'MANUAL', source: 'approval-policy' }));
});
