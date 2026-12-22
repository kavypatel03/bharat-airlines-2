import path from 'path';
import fs from 'fs';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { User, USER_ROLES } from '../models/User';
import { DataSource, DATA_LABELS } from '../models/DataSource';
import { ChartAccount, JournalEntry } from '../models/DoubleEntryLedger';
import { AuditEvent } from '../models/AuditEvent';
import { SimulationClock } from '../models/SimulationClock';
import { FreeTierCost } from '../models/FreeTierCost';
import { wrapWithDataLabel } from '../core/dataEnvelope';
import { createRateLimiter } from '../core/rateLimit';
import { requireAuth, requireRoles, signAuthToken, type AuthedRequest } from '../core/rbac';
import { idempotencyMiddleware } from '../core/idempotency';
import { postJournalEntry, reverseJournalEntry, computeTrialBalance } from '../core/doubleEntryEngine';
import { recordAuditEvent } from '../core/auditEngine';

export const foundationRouter = Router();

const authLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20, keyPrefix: 'auth' });
const sharedDir = path.resolve(__dirname, '../../../packages/shared');

function readSharedJson(filename: string): unknown {
  const fullPath = path.join(sharedDir, filename);
  return JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
}

// --- Public Health & Shared Contract ---
foundationRouter.get('/health', async (_req, res) => {
  const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
  res.json(
    wrapWithDataLabel(
      {
        status: 'ok',
        service: 'Bharat Airlines 2.0 Backend',
        phase: 'PHASE_1_FOUNDATION',
        paymentMode: env.paymentMode,
        realWallTime: new Date().toISOString(),
        simTime: clock?.simTime ?? null,
        clockMode: clock?.mode ?? 'PAUSED',
      },
      { dataLabel: 'REAL', source: 'bharat-airlines-2-backend', simTime: clock?.simTime }
    )
  );
});

foundationRouter.get('/shared/theme', (_req, res) => {
  res.json(readSharedJson('theme.json'));
});

foundationRouter.get('/shared/contract', (_req, res) => {
  res.json(readSharedJson('api-contract.v2.json'));
});

// --- Auth & 9-Role RBAC (Prompt 3.10) ---
const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2).max(120),
  role: z.enum(USER_ROLES).optional(),
  companyName: z.string().optional(),
  gstNumber: z.string().optional(),
  consentMarketing: z.boolean().optional(),
  consentPartnerSharing: z.boolean().optional(),
});

foundationRouter.post('/auth/register', authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid registration details.', details: parsed.error.flatten() });
    return;
  }

  const requestedRole = parsed.data.role ?? 'CUSTOMER';
  // Self-registration only permits CUSTOMER or CORPORATE. Privileged roles require MD provisioning.
  if (requestedRole !== 'CUSTOMER' && requestedRole !== 'CORPORATE') {
    res.status(403).json({ error: 'Privileged roles must be provisioned by the Managing Director.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const exists = await User.findOne({ email });
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const user = await User.create({
    email,
    passwordHash,
    fullName: parsed.data.fullName,
    role: requestedRole,
    companyName: parsed.data.companyName,
    gstNumber: parsed.data.gstNumber,
    consentMarketing: parsed.data.consentMarketing ?? false,
    consentPartnerSharing: parsed.data.consentPartnerSharing ?? false,
    consentUpdatedAt: new Date(),
  });

  const token = signAuthToken(user);
  await recordAuditEvent({
    actorUserId: user._id.toString(),
    actorRole: user.role,
    actorName: user.fullName,
    module: 'SECURITY',
    action: 'ACCOUNT_REGISTERED',
    entityType: 'User',
    entityId: user._id.toString(),
    reason: 'New user registration with explicit consent preferences.',
    outcome: 'SUCCESS',
    dataLabel: 'MANUAL',
  });

  res.status(201).json({
    token,
    user: {
      id: user._id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      mfaEnabled: user.mfaEnabled,
      consentMarketing: user.consentMarketing,
      consentPartnerSharing: user.consentPartnerSharing,
    },
  });
});

// MD-only staff provisioning for least-privilege roles (ENGINEER, PILOT, SAFETY, FINANCE, etc.)
foundationRouter.post('/auth/staff', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    email: z.string().email(),
    password: z.string().min(8),
    fullName: z.string().min(2).max(120),
    role: z.enum(USER_ROLES),
    licenceNumber: z.string().optional(),
    stationIata: z.string().optional(),
    mfaEnabled: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid staff account payload.', details: parsed.error.flatten() });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const exists = await User.findOne({ email });
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const { password: rawPassword, ...staffFields } = parsed.data;
  const passwordHash = await bcrypt.hash(rawPassword, 10);
  const staff = await User.create({
    ...staffFields,
    email,
    passwordHash,
  });

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'SECURITY',
    action: 'STAFF_ACCOUNT_PROVISIONED',
    entityType: 'User',
    entityId: staff._id.toString(),
    reason: `Provisioned ${staff.role} account.`,
    outcome: 'SUCCESS',
    dataLabel: 'MANUAL',
  });

  res.status(201).json({
    user: {
      id: staff._id,
      email: staff.email,
      fullName: staff.fullName,
      role: staff.role,
      licenceNumber: staff.licenceNumber,
      stationIata: staff.stationIata,
      mfaEnabled: staff.mfaEnabled,
    },
  });
});

foundationRouter.post('/auth/login', authLimiter, async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = await User.findOne({ email: parsed.data.email.toLowerCase() });
  if (!user || !user.active) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    res.status(423).json({ error: 'Account temporarily locked due to repeated failed attempts.' });
    return;
  }

  const match = await bcrypt.compare(parsed.data.password, user.passwordHash);
  if (!match) {
    user.failedLoginAttempts += 1;
    if (user.failedLoginAttempts >= 5) {
      user.lockedUntil = new Date(Date.now() + 15 * 60_000);
    }
    await user.save();
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  user.failedLoginAttempts = 0;
  user.lockedUntil = undefined;
  user.lastLoginAt = new Date();
  await user.save();

  const token = signAuthToken(user);
  res.json({
    token,
    user: {
      id: user._id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      mfaEnabled: user.mfaEnabled,
      licenceNumber: user.licenceNumber,
      stationIata: user.stationIata,
    },
  });
});

foundationRouter.get('/auth/me', requireAuth, async (req: AuthedRequest, res) => {
  const user = await User.findById(req.user!.userId).select('-passwordHash').lean();
  res.json(wrapWithDataLabel(user, { dataLabel: 'REAL', source: 'users-collection' }));
});

foundationRouter.post('/auth/logout-all', requireAuth, async (req: AuthedRequest, res) => {
  await User.findByIdAndUpdate(req.user!.userId, { $inc: { sessionVersion: 1 } });
  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'SECURITY',
    action: 'LOGOUT_ALL_DEVICES',
    entityType: 'User',
    entityId: req.user!.userId,
    reason: 'User revoked all active sessions.',
    outcome: 'SUCCESS',
  });
  res.json({ message: 'All active sessions have been revoked.' });
});

// --- Data Source Register (Prompt 4.3) ---
foundationRouter.get('/data-sources', requireAuth, async (_req, res) => {
  const sources = await DataSource.find().sort({ sourceKey: 1 }).lean();
  res.json(wrapWithDataLabel(sources, { dataLabel: 'MANUAL', source: 'data-source-register' }));
});

foundationRouter.post('/data-sources', requireAuth, requireRoles('MD', 'SAFETY', 'FINANCE'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    sourceKey: z.string().min(2).max(60),
    sourceName: z.string().min(2),
    owner: z.string().min(2),
    urlOrDocumentRef: z.string().min(2),
    licenceAndTerms: z.string().min(2),
    commercialUseAllowed: z.boolean().default(false),
    automatedAccessAllowed: z.boolean().default(false),
    updateFrequency: z.string().min(2),
    fieldsUsed: z.array(z.string()).default([]),
    dataLabel: z.enum(DATA_LABELS),
    qualityScore: z.number().min(0).max(100).default(50),
    fallbackMethod: z.string().min(2),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid data source payload.', details: parsed.error.flatten() });
    return;
  }

  const key = parsed.data.sourceKey.toUpperCase();
  const doc = await DataSource.findOneAndUpdate(
    { sourceKey: key },
    { ...parsed.data, sourceKey: key, lastSuccessfulUpdate: new Date() },
    { upsert: true, new: true }
  );

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'DATA_GOVERNANCE',
    action: 'DATA_SOURCE_UPSERTED',
    entityType: 'DataSource',
    entityId: doc.sourceKey,
    reason: `Registered/updated data source (${doc.dataLabel}).`,
    outcome: 'SUCCESS',
    dataLabel: doc.dataLabel,
  });

  res.status(201).json(wrapWithDataLabel(doc, { dataLabel: doc.dataLabel, source: 'data-source-register' }));
});

// --- Separate Simulation Clock (Prompt 4.4) ---
foundationRouter.get('/sim-clock', requireAuth, async (_req, res) => {
  const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
  res.json(
    wrapWithDataLabel(
      {
        simTime: clock?.simTime ?? new Date(),
        realWallTime: new Date(),
        mode: clock?.mode ?? 'PAUSED',
        speedMultiplier: clock?.speedMultiplier ?? 1,
        notes: clock?.notes ?? '',
      },
      { dataLabel: 'SIMULATED', source: 'simulation-clock', simTime: clock?.simTime }
    )
  );
});

foundationRouter.post('/sim-clock/advance', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    unit: z.enum(['HOUR', 'DAY', 'WEEK', 'MONTH']),
    amount: z.number().int().min(1).max(24).default(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Specify unit (HOUR|DAY|WEEK|MONTH) and amount (1-24).' });
    return;
  }

  const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' });
  if (!clock) {
    res.status(404).json({ error: 'Simulation clock is not initialized.' });
    return;
  }

  const msMap = {
    HOUR: 3_600_000,
    DAY: 86_400_000,
    WEEK: 7 * 86_400_000,
    MONTH: 30 * 86_400_000,
  };
  const previousSimTime = clock.simTime;
  clock.simTime = new Date(clock.simTime.getTime() + msMap[parsed.data.unit] * parsed.data.amount);
  clock.lastUpdatedWallTime = new Date();
  await clock.save();

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'SIM_CLOCK',
    action: 'CLOCK_ADVANCED',
    reason: `Advanced simulation clock by ${parsed.data.amount} ${parsed.data.unit}.`,
    outcome: 'SUCCESS',
    details: { previousSimTime, newSimTime: clock.simTime },
    dataLabel: 'SIMULATED',
    simDate: clock.simTime,
  });

  res.json(
    wrapWithDataLabel(
      {
        previousSimTime,
        simTime: clock.simTime,
        realWallTime: new Date(),
        mode: clock.mode,
      },
      { dataLabel: 'SIMULATED', source: 'simulation-clock', simTime: clock.simTime }
    )
  );
});

foundationRouter.patch('/sim-clock/mode', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    mode: z.enum(['PAUSED', 'REAL_TIME', 'FAST_FORWARD']),
    speedMultiplier: z.number().int().min(1).max(3600).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid simulation clock mode.' });
    return;
  }
  const clock = await SimulationClock.findOneAndUpdate(
    { singletonKey: 'GLOBAL_CLOCK' },
    { mode: parsed.data.mode, ...(parsed.data.speedMultiplier ? { speedMultiplier: parsed.data.speedMultiplier } : {}), lastUpdatedWallTime: new Date() },
    { new: true }
  );
  res.json(wrapWithDataLabel(clock, { dataLabel: 'SIMULATED', source: 'simulation-clock', simTime: clock?.simTime }));
});

// --- Double-Entry Accounting Ledger (Prompt 3.8) ---
foundationRouter.get('/ledger/accounts', requireAuth, requireRoles('MD', 'FINANCE'), async (_req, res) => {
  const accounts = await ChartAccount.find({ active: true }).sort({ code: 1 }).lean();
  res.json(wrapWithDataLabel(accounts, { dataLabel: 'MANUAL', source: 'chart-of-accounts' }));
});

foundationRouter.get('/ledger/entries', requireAuth, requireRoles('MD', 'FINANCE'), async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 50), 200);
  const entries = await JournalEntry.find().sort({ entryNumber: -1 }).limit(limit).lean();
  res.json(wrapWithDataLabel(entries, { dataLabel: 'SIMULATED', source: 'double-entry-ledger' }));
});

foundationRouter.post(
  '/ledger/entries',
  requireAuth,
  requireRoles('MD', 'FINANCE'),
  idempotencyMiddleware({ required: true }),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      description: z.string().min(3),
      sourceModule: z.string().min(2),
      referenceType: z.string().optional(),
      referenceId: z.string().optional(),
      currency: z.string().default('INR'),
      exchangeRateToINR: z.number().positive().default(1),
      dataLabel: z.enum(DATA_LABELS).default('SIMULATED'),
      lines: z
        .array(
          z.object({
            accountCode: z.string().min(2),
            debitINR: z.number().min(0),
            creditINR: z.number().min(0),
            memo: z.string().optional(),
          })
        )
        .min(2),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid journal entry payload.', details: parsed.error.flatten() });
      return;
    }

    const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
    try {
      const je = await postJournalEntry({
        ...parsed.data,
        simDate: clock?.simTime ?? new Date(),
        postedByUserId: req.user!.userId,
        postedByRole: req.user!.role,
        postedByName: req.user!.fullName,
      });
      await recordAuditEvent({
        actorUserId: req.user!.userId,
        actorRole: req.user!.role,
        actorName: req.user!.fullName,
        module: 'FINANCE_LEDGER',
        action: 'JOURNAL_ENTRY_POSTED',
        entityType: 'JournalEntry',
        entityId: String(je.entryNumber),
        reason: je.description,
        outcome: 'SUCCESS',
        details: { totalDebitINR: je.totalDebitINR, totalCreditINR: je.totalCreditINR },
        dataLabel: je.dataLabel,
        simDate: je.simDate,
      });
      res.status(201).json(wrapWithDataLabel(je, { dataLabel: je.dataLabel, source: 'double-entry-ledger', simTime: je.simDate }));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  }
);

foundationRouter.post(
  '/ledger/entries/:entryNumber/reverse',
  requireAuth,
  requireRoles('MD', 'FINANCE'),
  idempotencyMiddleware({ required: true }),
  async (req: AuthedRequest, res) => {
    const schema = z.object({ reason: z.string().min(3) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'A reversal reason is required.' });
      return;
    }
    const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
    try {
      const reversal = await reverseJournalEntry({
        entryNumber: Number(req.params.entryNumber),
        simDate: clock?.simTime ?? new Date(),
        reason: parsed.data.reason,
        postedByUserId: req.user!.userId,
        postedByRole: req.user!.role,
        postedByName: req.user!.fullName,
      });
      res.status(201).json(wrapWithDataLabel(reversal, { dataLabel: reversal.dataLabel, source: 'double-entry-ledger', simTime: reversal.simDate }));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  }
);

foundationRouter.get('/ledger/trial-balance', requireAuth, requireRoles('MD', 'FINANCE'), async (_req, res) => {
  const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).lean();
  const tb = await computeTrialBalance();
  res.json(wrapWithDataLabel(tb, { dataLabel: 'SIMULATED', source: 'double-entry-ledger', simTime: clock?.simTime }));
});

// --- Immutable Audit Log ---
foundationRouter.get('/audit', requireAuth, requireRoles('MD', 'SAFETY', 'FINANCE'), async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (typeof req.query.module === 'string') filter.module = req.query.module;
  const limit = Math.min(Number(req.query.limit || 100), 250);
  const events = await AuditEvent.find(filter).sort({ eventNumber: -1 }).limit(limit).lean();
  res.json(wrapWithDataLabel(events, { dataLabel: 'REAL', source: 'audit-events' }));
});

foundationRouter.post('/audit/:eventId/correct', requireAuth, requireRoles('MD', 'SAFETY', 'FINANCE'), async (req: AuthedRequest, res) => {
  const schema = z.object({ reason: z.string().min(3), details: z.record(z.unknown()).optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Correction reason is required.' });
    return;
  }
  const original = await AuditEvent.findById(req.params.eventId).lean();
  if (!original) {
    res.status(404).json({ error: 'Original audit event not found.' });
    return;
  }
  const correction = await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: original.module,
    action: 'LINKED_CORRECTION',
    entityType: original.entityType,
    entityId: original.entityId,
    reason: parsed.data.reason,
    outcome: 'SUCCESS',
    details: parsed.data.details,
    correctionOfId: original._id.toString(),
    dataLabel: 'MANUAL',
  });
  res.status(201).json(wrapWithDataLabel(correction, { dataLabel: 'MANUAL', source: 'audit-events' }));
});

// --- Free-Tier & Production Cost Dashboard (Prompt 4.7) ---
foundationRouter.get('/infrastructure-costs', requireAuth, requireRoles('MD', 'FINANCE'), async (_req, res) => {
  const items = await FreeTierCost.find().sort({ serviceKey: 1 }).lean();
  const warnings = items.filter((i) => i.currentUsagePct >= i.warningThresholdPct);
  const estimatedMonthlyTotalINR = items.reduce((s, i) => s + i.estimatedMonthlyProductionINR, 0);
  res.json(
    wrapWithDataLabel(
      { items, warnings, estimatedMonthlyTotalINR },
      { dataLabel: 'ESTIMATED', source: 'infrastructure-cost-register' }
    )
  );
});

foundationRouter.post('/infrastructure-costs', requireAuth, requireRoles('MD', 'FINANCE'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    serviceKey: z.string().min(2),
    serviceName: z.string().min(2),
    category: z.enum(['HOSTING', 'DATABASE', 'MESSAGING', 'MAPS', 'PAYMENTS', 'SECURITY', 'AVIATION_DATA', 'REGULATORY', 'STAFFING']),
    tierType: z.enum(['GENUINELY_FREE', 'FREE_TIER_MAY_BECOME_PAID', 'PAID_LICENCE_REQUIRED']),
    freeLimitSummary: z.string().min(2),
    currentUsagePct: z.number().min(0).max(100),
    warningThresholdPct: z.number().min(1).max(100).default(80),
    estimatedMonthlyProductionINR: z.number().min(0),
    commercialUsePermittedOnFreeTier: z.boolean().default(false),
    notes: z.string().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cost entry payload.', details: parsed.error.flatten() });
    return;
  }
  const key = parsed.data.serviceKey.toUpperCase();
  const doc = await FreeTierCost.findOneAndUpdate(
    { serviceKey: key },
    { ...parsed.data, serviceKey: key, dataLabel: 'ESTIMATED' },
    { upsert: true, new: true }
  );
  res.status(201).json(wrapWithDataLabel(doc, { dataLabel: 'ESTIMATED', source: 'infrastructure-cost-register' }));
});
