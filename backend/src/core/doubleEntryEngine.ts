import { ChartAccount, JournalEntry, type IJournalEntry } from '../models/DoubleEntryLedger';
import type { DataLabel } from '../models/DataSource';
import type mongoose from 'mongoose';

export interface PostJournalInput {
  simDate: Date;
  description: string;
  sourceModule: string;
  referenceType?: string;
  referenceId?: string;
  currency?: string;
  exchangeRateToINR?: number;
  lines: Array<{
    accountCode: string;
    debitINR: number;
    creditINR: number;
    memo?: string;
  }>;
  postedByUserId?: string | mongoose.Types.ObjectId;
  postedByRole: string;
  postedByName: string;
  dataLabel?: DataLabel;
  reversalOfEntryNumber?: number;
  isReversal?: boolean;
}

async function nextEntryNumber(): Promise<number> {
  const last = await JournalEntry.findOne().sort({ entryNumber: -1 }).select('entryNumber').lean();
  return (last?.entryNumber ?? 1000) + 1;
}

export async function postJournalEntry(input: PostJournalInput): Promise<IJournalEntry> {
  const codes = [...new Set(input.lines.map((l) => l.accountCode))];
  const accounts = await ChartAccount.find({ code: { $in: codes }, active: true }).lean();
  const accountMap = new Map(accounts.map((a) => [a.code, a]));

  for (const code of codes) {
    if (!accountMap.has(code)) {
      throw new Error(`Unknown or inactive Chart of Accounts code: ${code}`);
    }
  }

  const enrichedLines = input.lines.map((l) => ({
    accountCode: l.accountCode,
    accountName: accountMap.get(l.accountCode)!.name,
    debitINR: Number(l.debitINR || 0),
    creditINR: Number(l.creditINR || 0),
    memo: l.memo,
  }));

  const sumDebit = enrichedLines.reduce((acc, l) => acc + Math.round(l.debitINR * 100), 0);
  const sumCredit = enrichedLines.reduce((acc, l) => acc + Math.round(l.creditINR * 100), 0);
  if (sumDebit <= 0 || sumDebit !== sumCredit) {
    throw new Error(`Double-entry imbalance: debits (${sumDebit / 100}) must equal credits (${sumCredit / 100}).`);
  }

  const entryNumber = await nextEntryNumber();
  return JournalEntry.create({
    entryNumber,
    simDate: input.simDate,
    description: input.description,
    sourceModule: input.sourceModule,
    referenceType: input.referenceType,
    referenceId: input.referenceId,
    currency: input.currency || 'INR',
    exchangeRateToINR: input.exchangeRateToINR || 1,
    lines: enrichedLines,
    totalDebitINR: sumDebit / 100,
    totalCreditINR: sumCredit / 100,
    postedByUserId: input.postedByUserId,
    postedByRole: input.postedByRole,
    postedByName: input.postedByName,
    dataLabel: input.dataLabel || 'SIMULATED',
    reversalOfEntryNumber: input.reversalOfEntryNumber,
    isReversal: Boolean(input.isReversal),
  });
}

export async function reverseJournalEntry(options: {
  entryNumber: number;
  simDate: Date;
  reason: string;
  postedByUserId?: string;
  postedByRole: string;
  postedByName: string;
}): Promise<IJournalEntry> {
  const original = await JournalEntry.findOne({ entryNumber: options.entryNumber }).lean();
  if (!original) {
    throw new Error(`Journal entry #${options.entryNumber} not found.`);
  }
  const alreadyReversed = await JournalEntry.findOne({ reversalOfEntryNumber: options.entryNumber }).lean();
  if (alreadyReversed) {
    throw new Error(`Journal entry #${options.entryNumber} was already reversed by #${alreadyReversed.entryNumber}.`);
  }

  const reversedLines = original.lines.map((line) => ({
    accountCode: line.accountCode,
    debitINR: line.creditINR,
    creditINR: line.debitINR,
    memo: `Reversal of JE #${original.entryNumber}: ${options.reason}`,
  }));

  return postJournalEntry({
    simDate: options.simDate,
    description: `REVERSAL of JE #${original.entryNumber} — ${options.reason}`,
    sourceModule: original.sourceModule,
    referenceType: 'REVERSAL',
    referenceId: String(original.entryNumber),
    currency: original.currency,
    exchangeRateToINR: original.exchangeRateToINR,
    lines: reversedLines,
    postedByUserId: options.postedByUserId,
    postedByRole: options.postedByRole,
    postedByName: options.postedByName,
    dataLabel: original.dataLabel,
    reversalOfEntryNumber: original.entryNumber,
    isReversal: true,
  });
}

export async function computeTrialBalance() {
  const accounts = await ChartAccount.find({ active: true }).sort({ code: 1 }).lean();
  const entries = await JournalEntry.find().lean();

  const totals = new Map<string, { debitINR: number; creditINR: number }>();
  for (const acc of accounts) totals.set(acc.code, { debitINR: 0, creditINR: 0 });

  for (const je of entries) {
    for (const line of je.lines) {
      const curr = totals.get(line.accountCode) ?? { debitINR: 0, creditINR: 0 };
      curr.debitINR = Math.round((curr.debitINR + line.debitINR) * 100) / 100;
      curr.creditINR = Math.round((curr.creditINR + line.creditINR) * 100) / 100;
      totals.set(line.accountCode, curr);
    }
  }

  const rows = accounts.map((acc) => {
    const t = totals.get(acc.code)!;
    const netBalanceINR =
      acc.normalBalance === 'DEBIT'
        ? Math.round((t.debitINR - t.creditINR) * 100) / 100
        : Math.round((t.creditINR - t.debitINR) * 100) / 100;
    return {
      code: acc.code,
      name: acc.name,
      type: acc.type,
      normalBalance: acc.normalBalance,
      debitINR: t.debitINR,
      creditINR: t.creditINR,
      netBalanceINR,
    };
  });

  const totalDebitINR = Math.round(rows.reduce((s, r) => s + r.debitINR, 0) * 100) / 100;
  const totalCreditINR = Math.round(rows.reduce((s, r) => s + r.creditINR, 0) * 100) / 100;

  return {
    rows,
    totalDebitINR,
    totalCreditINR,
    balanced: totalDebitINR === totalCreditINR,
    entryCount: entries.length,
    highlights: {
      cashReceivedBalanceINR: rows.find((r) => r.code === '1010')?.netBalanceINR ?? 0,
      deferredTicketRevenueINR: rows.find((r) => r.code === '2100')?.netBalanceINR ?? 0,
      taxPayableINR: rows.find((r) => r.code === '2200')?.netBalanceINR ?? 0,
      refundLiabilityINR: rows.find((r) => r.code === '2300')?.netBalanceINR ?? 0,
      flownPassengerRevenueINR: rows.find((r) => r.code === '4010')?.netBalanceINR ?? 0,
    },
  };
}
