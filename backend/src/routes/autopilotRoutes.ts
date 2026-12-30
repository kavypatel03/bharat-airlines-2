import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { User } from '../models/User';
import { AutopilotState, DecisionInboxItem } from '../models/DecisionInbox';
import { WorkflowRun } from '../models/WorkflowRun';
import { ApprovalPolicy, ensureApprovalPolicy } from '../models/ApprovalPolicy';
import { AgentActivityLog, AgentControl } from '../models/AgentActivityLog';
import { SimulationClock } from '../models/SimulationClock';
import { ensureAgentControls, runTick } from '../core/tick';
import { resetAirlineToDayZero, startAirlineDayOne } from '../core/startAirline';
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
  const [result, tick] = await Promise.all([
    runAutonomousCycle(),
    runTick({ advanceSimHours: 0.5 }),
  ]);
  res.json(
    wrapWithDataLabel(
      { ...result, tickId: tick.tickId, agentsRun: tick.agentsRun },
      { dataLabel: 'SIMULATED', source: 'autonomous-ai-engine' }
    )
  );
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

autopilotRouter.post('/internal/tick', async (req, res) => {
  const configuredSecret = process.env.TICK_SECRET;
  const providedSecret = req.header('x-tick-secret');
  if (!configuredSecret || !providedSecret || providedSecret !== configuredSecret) {
    res.status(401).json({ error: 'Unauthorized tick request.' });
    return;
  }

  const schema = z.object({ advanceSimHours: z.number().positive().max(720).optional() }).optional();
  const parsed = schema.safeParse(req.body);
  const result = await runTick({
    advanceSimHours: parsed.success ? parsed.data?.advanceSimHours : undefined,
  });
  res.json(wrapWithDataLabel(result, { dataLabel: 'SIMULATED', source: 'tick-engine' }));
});

autopilotRouter.post('/tick/catch-up', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (req, res) => {
  const schema = z.object({ advanceSimHours: z.number().positive().max(168).optional() }).optional();
  const parsed = schema.safeParse(req.body);
  const result = await runTick({
    advanceSimHours: parsed.success ? parsed.data?.advanceSimHours : undefined,
  });
  res.json(wrapWithDataLabel(result, { dataLabel: 'SIMULATED', source: 'tick-engine' }));
});

autopilotRouter.patch('/sim-clock/speed', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({ speedMultiplier: z.union([z.literal(1), z.literal(60), z.literal(600)]) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'speedMultiplier must be 1, 60, or 600.' });
    return;
  }

  const clock = await SimulationClock.findOneAndUpdate(
    { singletonKey: 'GLOBAL_CLOCK' },
    { $set: { speedMultiplier: parsed.data.speedMultiplier, mode: 'FAST_FORWARD', lastUpdatedWallTime: new Date() } },
    { upsert: true, returnDocument: 'after' }
  );

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'SIM_CLOCK',
    action: 'SPEED_UPDATED',
    entityType: 'SimulationClock',
    entityId: 'GLOBAL_CLOCK',
    reason: `MD set simulation speed to ${parsed.data.speedMultiplier}x.`,
    outcome: 'SUCCESS',
    dataLabel: 'MANUAL',
  });

  res.json(wrapWithDataLabel(clock, { dataLabel: 'MANUAL', source: 'sim-clock' }));
});

autopilotRouter.get('/agents', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  await ensureAgentControls();
  const [controls, allLogs] = await Promise.all([
    AgentControl.find().sort({ agentKey: 1 }).lean(),
    AgentActivityLog.find().sort({ createdAt: -1 }).limit(140).lean(),
  ]);

  const logsByAgent = new Map<string, typeof allLogs>();
  for (const log of allLogs) {
    const arr = logsByAgent.get(log.agent) ?? [];
    if (arr.length < 20) arr.push(log);
    logsByAgent.set(log.agent, arr);
  }

  const agents = controls.map((c) => ({
    ...c,
    recentActions: logsByAgent.get(c.agentKey) ?? [],
  }));
  res.json(wrapWithDataLabel(agents, { dataLabel: 'SIMULATED', source: 'agent-engine' }));
});

autopilotRouter.patch('/agents/:agentKey', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    paused: z.boolean().optional(),
    limits: z.record(z.union([z.number(), z.string(), z.boolean()])).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid agent update payload.' });
    return;
  }

  await ensureAgentControls();
  const agentKey = String(req.params.agentKey);
  const existing = await AgentControl.findOne({ agentKey });
  if (!existing) {
    res.status(404).json({ error: `Agent '${agentKey}' not found.` });
    return;
  }

  if (typeof parsed.data.paused === 'boolean') existing.paused = parsed.data.paused;
  if (parsed.data.limits) existing.limits = { ...existing.limits, ...parsed.data.limits };
  await existing.save();

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'AGENTS',
    action: parsed.data.paused === true ? 'AGENT_PAUSED' : parsed.data.paused === false ? 'AGENT_RESUMED' : 'AGENT_LIMITS_UPDATED',
    entityType: 'AgentControl',
    entityId: agentKey,
    reason: `MD updated agent '${agentKey}'.`,
    outcome: 'SUCCESS',
    details: parsed.data as Record<string, unknown>,
    dataLabel: 'MANUAL',
  });

  res.json(wrapWithDataLabel(existing, { dataLabel: 'MANUAL', source: 'agent-engine' }));
});

autopilotRouter.post('/airline/start-day-one', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const result = await startAirlineDayOne({
    userId: req.user!.userId,
    role: req.user!.role,
    fullName: req.user!.fullName,
  });
  res.json(wrapWithDataLabel(result, { dataLabel: 'MANUAL', source: 'day1-launch-orchestrator' }));
});

autopilotRouter.post('/airline/reset', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    confirm: z.literal('RESET'),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide confirm: "RESET" and your MD password.' });
    return;
  }

  const mdUser = await User.findById(req.user!.userId).select('passwordHash email role fullName').lean();
  if (!mdUser || !(await bcrypt.compare(parsed.data.password, mdUser.passwordHash))) {
    await recordAuditEvent({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      module: 'AIRLINE_LAUNCH',
      action: 'AIRLINE_RESET_DENIED',
      entityType: 'AutopilotState',
      entityId: 'AUTOPILOT',
      reason: 'MD password verification failed during Day-0 reset attempt.',
      outcome: 'BLOCKED',
      dataLabel: 'MANUAL',
    });
    res.status(401).json({ error: 'Invalid MD password. Reset aborted.' });
    return;
  }

  const result = await resetAirlineToDayZero({
    userId: req.user!.userId,
    role: req.user!.role,
    fullName: req.user!.fullName,
  });
  res.json(wrapWithDataLabel(result, { dataLabel: 'MANUAL', source: 'day0-reset' }));
});
