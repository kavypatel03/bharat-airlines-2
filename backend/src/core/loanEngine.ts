import { Loan, type ILoan, type ILoanRepaymentRow } from '../models/Loan';
import { ChartAccount } from '../models/DoubleEntryLedger';
import { computeTrialBalance, postJournalEntry } from './doubleEntryEngine';
import { pushMdUpdate } from './workflowEngine';

export async function ensureInterestExpenseAccount(): Promise<void> {
  await ChartAccount.updateOne(
    { code: '5050' },
    {
      $setOnInsert: {
        code: '5050',
        name: 'Finance & Loan Interest Expense',
        type: 'EXPENSE',
        normalBalance: 'DEBIT',
        description: 'Interest portion of aviation loan EMIs and late penalties.',
        active: true,
      },
    },
    { upsert: true }
  );
}

/**
 * Standard reducing-balance EMI rounded to the nearest rupee.
 */
export function calculateMonthlyEmiINR(principalINR: number, annualRatePct: number, tenureMonths: number): number {
  if (tenureMonths <= 0) return 0;
  if (annualRatePct <= 0) return Math.round(principalINR / tenureMonths);
  const r = annualRatePct / 1200;
  const factor = Math.pow(1 + r, tenureMonths);
  return Math.round((principalINR * r * factor) / (factor - 1));
}

function addMonthsUtc(base: Date, months: number): Date {
  const d = new Date(base.getTime());
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

/**
 * Generates the full repayment schedule. Final installment absorbs rounding
 * so that sum(principalINR) === principalINR exactly to the rupee.
 */
export function buildRepaymentSchedule(input: {
  principalINR: number;
  annualRatePct: number;
  tenureMonths: number;
  startDate: Date;
}): { emiINR: number; schedule: ILoanRepaymentRow[] } {
  const emiINR = calculateMonthlyEmiINR(input.principalINR, input.annualRatePct, input.tenureMonths);
  const r = input.annualRatePct / 1200;
  let balance = Math.round(input.principalINR);
  const schedule: ILoanRepaymentRow[] = [];

  for (let i = 1; i <= input.tenureMonths; i++) {
    const interestINR = Math.round(balance * r);
    const isLast = i === input.tenureMonths;
    const principalINR = isLast ? balance : Math.min(balance, Math.max(0, emiINR - interestINR));
    const rowEmiINR = isLast ? principalINR + interestINR : emiINR;
    balance = Math.max(0, balance - principalINR);

    schedule.push({
      installmentNumber: i,
      dueDate: addMonthsUtc(input.startDate, i),
      emiINR: rowEmiINR,
      interestINR,
      principalINR,
      balanceAfterINR: balance,
      status: 'PENDING',
      penaltyINR: 0,
    });
  }

  return { emiINR, schedule };
}

export async function disburseLoan(input: {
  loanCode: string;
  acceptedByName: string;
  acceptedByUserId?: string;
  simDate: Date;
}): Promise<ILoan> {
  const loan = await Loan.findOne({ loanCode: input.loanCode.toUpperCase() });
  if (!loan) throw new Error(`Loan ${input.loanCode} not found.`);
  if (loan.status !== 'APPROVED' && loan.status !== 'APPROVED_WITH_HIGHER_RATE') {
    throw new Error(`Loan ${loan.loanCode} cannot be accepted in status ${loan.status}.`);
  }

  const { emiINR, schedule } = buildRepaymentSchedule({
    principalINR: loan.amountINR,
    annualRatePct: loan.annualRatePct,
    tenureMonths: loan.tenureMonths,
    startDate: input.simDate,
  });

  const je = await postJournalEntry({
    simDate: input.simDate,
    description: `Loan disbursal ${loan.loanCode} from ${loan.bankName}`,
    sourceModule: 'LOANS',
    referenceType: 'LOAN_DISBURSAL',
    referenceId: loan.loanCode,
    lines: [
      { accountCode: '1010', debitINR: loan.amountINR, creditINR: 0, memo: `${loan.loanCode} cash received` },
      { accountCode: '2500', debitINR: 0, creditINR: loan.amountINR, memo: `${loan.loanCode} principal payable` },
    ],
    postedByUserId: input.acceptedByUserId,
    postedByRole: 'MD',
    postedByName: input.acceptedByName,
    dataLabel: 'MANUAL',
  });

  loan.status = 'ACTIVE';
  loan.emiINR = emiINR;
  loan.outstandingPrincipalINR = loan.amountINR;
  loan.disbursedAt = input.simDate;
  loan.disbursalJournalEntryNumber = je.entryNumber;
  loan.acceptedByName = input.acceptedByName;
  loan.repaymentSchedule = schedule;
  await loan.save();
  return loan;
}

/**
 * Called by runTick: posts every due PENDING EMI on or before simTime.
 * If cash is insufficient, marks the row MISSED with a 2% penalty and alerts the MD.
 */
export async function processDueEmis(simTime: Date): Promise<{ paid: number; missed: number }> {
  await ensureInterestExpenseAccount();
  const loans = await Loan.find({ status: 'ACTIVE' });
  let paid = 0;
  let missed = 0;

  for (const loan of loans) {
    let changed = false;

    for (const row of loan.repaymentSchedule) {
      if (row.status !== 'PENDING') continue;
      if (new Date(row.dueDate).getTime() > simTime.getTime()) continue;

      const tb = await computeTrialBalance();
      const cashINR = tb.highlights.cashReceivedBalanceINR;

      if (cashINR >= row.emiINR) {
        const je = await postJournalEntry({
          simDate: simTime,
          description: `EMI #${row.installmentNumber} for loan ${loan.loanCode}`,
          sourceModule: 'LOANS',
          referenceType: 'LOAN_EMI',
          referenceId: `${loan.loanCode}-${row.installmentNumber}`,
          lines: [
            { accountCode: '2500', debitINR: row.principalINR, creditINR: 0, memo: 'Principal repayment' },
            ...(row.interestINR > 0
              ? [{ accountCode: '5050', debitINR: row.interestINR, creditINR: 0, memo: 'Loan interest expense' }]
              : []),
            { accountCode: '1010', debitINR: 0, creditINR: row.emiINR, memo: 'Cash paid for EMI' },
          ],
          postedByRole: 'SYSTEM',
          postedByName: 'Loan EMI Engine',
          dataLabel: 'SIMULATED',
        });

        row.status = 'PAID';
        row.paidAt = simTime;
        row.journalEntryNumber = je.entryNumber;
        loan.outstandingPrincipalINR = Math.max(0, loan.outstandingPrincipalINR - row.principalINR);
        paid += 1;
        changed = true;
      } else {
        const penaltyINR = Math.round(row.emiINR * 0.02);
        row.status = 'MISSED';
        row.penaltyINR = penaltyINR;
        loan.totalPenaltiesINR += penaltyINR;
        missed += 1;
        changed = true;

        await pushMdUpdate({
          source: 'Loan EMI Engine',
          severity: 'BLOCKED',
          title: `MISSED EMI #${row.installmentNumber} on ${loan.loanCode}`,
          message: `Cash INR ${cashINR.toLocaleString('en-IN')} is below EMI INR ${row.emiINR.toLocaleString('en-IN')}. Penalty INR ${penaltyINR.toLocaleString('en-IN')} added.`,
          dataLabel: 'SIMULATED',
        });
      }
    }

    if (changed) {
      const remainingPending = loan.repaymentSchedule.some((r) => r.status === 'PENDING');
      if (!remainingPending && loan.outstandingPrincipalINR === 0) {
        loan.status = 'PAID_OFF';
      }
      await loan.save();
    }
  }

  return { paid, missed };
}
