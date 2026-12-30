import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { Loan } from '../models/Loan';
import { AircraftTail } from '../models/Airworthiness';
import { JournalEntry } from '../models/DoubleEntryLedger';
import { SimulationClock } from '../models/SimulationClock';
import { requireAuth, requireRoles, type AuthedRequest } from '../core/rbac';
import { wrapWithDataLabel } from '../core/dataEnvelope';
import { scoreLoanApplication } from '../core/bankAgent';
import { disburseLoan } from '../core/loanEngine';
import { postJournalEntry } from '../core/doubleEntryEngine';
import { recordAuditEvent } from '../core/auditEngine';

export const financeRouter = Router();

async function getSimDate(): Promise<Date> {
  const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).select('simTime').lean();
  return clock?.simTime ? new Date(clock.simTime) : new Date();
}

financeRouter.get('/finance/loans', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const loans = await Loan.find().sort({ createdAt: -1 }).lean();
  const formatted = loans.map((l) => {
    const nextPending = l.repaymentSchedule.find((r) => r.status === 'PENDING');
    return {
      ...l,
      nextEmiDate: nextPending?.dueDate ?? null,
      nextEmiAmountINR: nextPending?.emiINR ?? 0,
      missedEmis: l.repaymentSchedule.filter((r) => r.status === 'MISSED').length,
      paidEmis: l.repaymentSchedule.filter((r) => r.status === 'PAID').length,
    };
  });
  res.json(wrapWithDataLabel(formatted, { dataLabel: 'MANUAL', source: 'finance-loans' }));
});

financeRouter.post('/finance/loans/apply', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    purpose: z.string().min(4),
    amountINR: z.number().positive(),
    tenureMonths: z.number().int().min(1).max(240),
    collateralDescription: z.string().min(3),
    collateralValueINR: z.number().min(0),
    bankName: z.string().min(2).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid loan application payload.', details: parsed.error.flatten() });
    return;
  }

  const decision = await scoreLoanApplication({
    amountINR: parsed.data.amountINR,
    tenureMonths: parsed.data.tenureMonths,
    collateralValueINR: parsed.data.collateralValueINR,
  });

  const loanCode = `LN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const loan = await Loan.create({
    loanCode,
    bankName: parsed.data.bankName || 'State Aviation Finance Bank',
    purpose: parsed.data.purpose,
    amountINR: parsed.data.amountINR,
    tenureMonths: parsed.data.tenureMonths,
    annualRatePct: decision.annualRatePct,
    collateralDescription: parsed.data.collateralDescription,
    collateralValueINR: parsed.data.collateralValueINR,
    status: decision.decision,
    scoring: {
      dscr: decision.dscr,
      cashRunwayMonths: decision.cashRunwayMonths,
      debtToEquity: decision.debtToEquity,
      collateralCoverage: decision.collateralCoverage,
      missedEmiCount: decision.missedEmiCount,
      score: decision.score,
      reasons: decision.reasons,
      hardQuestions: decision.hardQuestions,
    },
    appliedByName: req.user!.fullName,
    dataLabel: 'MANUAL',
  });

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'LOANS',
    action: 'LOAN_APPLIED',
    entityType: 'Loan',
    entityId: loanCode,
    reason: `Bank agent scored loan ${decision.score}/100 -> ${decision.decision}`,
    outcome: decision.decision === 'REJECTED' ? 'BLOCKED' : 'SUCCESS',
    dataLabel: 'MANUAL',
  });

  res.status(201).json(wrapWithDataLabel(loan, { dataLabel: 'MANUAL', source: 'bank-agent' }));
});

financeRouter.post('/finance/loans/:loanCode/accept', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  try {
    const simDate = await getSimDate();
    const loan = await disburseLoan({
      loanCode: String(req.params.loanCode),
      acceptedByName: req.user!.fullName,
      acceptedByUserId: req.user!.userId,
      simDate,
    });
    await recordAuditEvent({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      module: 'LOANS',
      action: 'LOAN_OFFER_ACCEPTED',
      entityType: 'Loan',
      entityId: loan.loanCode,
      reason: `Disbursed INR ${loan.amountINR.toLocaleString('en-IN')} at ${loan.annualRatePct}% p.a., EMI INR ${loan.emiINR.toLocaleString('en-IN')}.`,
      outcome: 'SUCCESS',
      dataLabel: 'MANUAL',
    });
    res.json(wrapWithDataLabel(loan, { dataLabel: 'MANUAL', source: 'finance-loans' }));
  } catch (err) {
    res.status(409).json({ error: (err as Error).message });
  }
});

financeRouter.post('/finance/loans/:loanCode/prepay', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({ amountINR: z.number().positive() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide positive amountINR.' });
    return;
  }

  const loan = await Loan.findOne({ loanCode: String(req.params.loanCode).toUpperCase() });
  if (!loan || loan.status !== 'ACTIVE') {
    res.status(404).json({ error: 'Active loan not found.' });
    return;
  }

  const repayINR = Math.min(parsed.data.amountINR, loan.outstandingPrincipalINR);
  const simDate = await getSimDate();
  await postJournalEntry({
    simDate,
    description: `Early principal prepayment on ${loan.loanCode}`,
    sourceModule: 'LOANS',
    referenceType: 'LOAN_PREPAY',
    referenceId: loan.loanCode,
    lines: [
      { accountCode: '2500', debitINR: repayINR, creditINR: 0, memo: 'Principal prepayment' },
      { accountCode: '1010', debitINR: 0, creditINR: repayINR, memo: 'Cash paid' },
    ],
    postedByUserId: req.user!.userId,
    postedByRole: req.user!.role,
    postedByName: req.user!.fullName,
    dataLabel: 'MANUAL',
  });

  loan.outstandingPrincipalINR = Math.max(0, loan.outstandingPrincipalINR - repayINR);
  if (loan.outstandingPrincipalINR === 0) loan.status = 'PAID_OFF';
  await loan.save();
  res.json(wrapWithDataLabel(loan, { dataLabel: 'MANUAL', source: 'finance-loans' }));
});

financeRouter.get('/finance/leases', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const leased = await AircraftTail.find({ ownership: 'LEASED' })
    .select('registration modelCode baseAirportIata operationalStatus monthlyLeaseINR maintenanceReserveINR ageYears')
    .sort({ registration: 1 })
    .lean();
  const totalMonthlyLeaseINR = leased.reduce((s, t) => s + (t.monthlyLeaseINR || 0), 0);
  res.json(wrapWithDataLabel({ leased, totalMonthlyLeaseINR }, { dataLabel: 'MANUAL', source: 'finance-leases' }));
});

async function queryHistory(q: Record<string, unknown>) {
  const filter: Record<string, unknown> = {};
  if (typeof q.module === 'string' && q.module && q.module !== 'ALL') {
    filter.sourceModule = q.module.toUpperCase();
  }
  if (typeof q.search === 'string' && q.search.trim()) {
    filter.description = { $regex: q.search.trim(), $options: 'i' };
  }
  if (typeof q.from === 'string' || typeof q.to === 'string') {
    const range: Record<string, Date> = {};
    if (typeof q.from === 'string' && q.from) range.$gte = new Date(q.from);
    if (typeof q.to === 'string' && q.to) range.$lte = new Date(q.to);
    if (Object.keys(range).length > 0) filter.simDate = range;
  }

  const entries = await JournalEntry.find(filter).sort({ entryNumber: -1 }).limit(500).lean();
  const totalDebitINR = Math.round(entries.reduce((s, e) => s + e.totalDebitINR, 0) * 100) / 100;
  const totalCreditINR = Math.round(entries.reduce((s, e) => s + e.totalCreditINR, 0) * 100) / 100;
  return { entries, totalDebitINR, totalCreditINR };
}

financeRouter.get('/finance/history', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (req, res) => {
  const data = await queryHistory(req.query as Record<string, unknown>);
  res.json(wrapWithDataLabel(data, { dataLabel: 'REAL', source: 'finance-history' }));
});

financeRouter.get('/finance/history.csv', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (req, res) => {
  const { entries } = await queryHistory(req.query as Record<string, unknown>);
  const header = 'EntryNumber,SimDate,Module,Description,DebitINR,CreditINR,PostedBy';
  const rows = entries.map((e) => {
    const desc = `"${String(e.description).replace(/"/g, '""')}"`;
    const by = `"${String(e.postedByName).replace(/"/g, '""')}"`;
    return [
      e.entryNumber,
      new Date(e.simDate).toISOString().slice(0, 10),
      e.sourceModule,
      desc,
      e.totalDebitINR,
      e.totalCreditINR,
      by,
    ].join(',');
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="bharat-airlines-finance-history.csv"');
  res.send([header, ...rows].join('\n'));
});
