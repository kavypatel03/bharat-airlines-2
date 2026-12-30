import { computeTrialBalance } from '../core/doubleEntryEngine';
import { Loan } from '../models/Loan';
import type { AirlineAgent } from './types';

export const cfoAgent: AirlineAgent = {
  key: 'cfo',
  name: 'Treasury & CFO Agent',
  role: 'Tracks real cash balance, deferred ticket revenue, trial balance integrity, and 7-day EMI cash warnings',
  defaultLimits: { lowCashWarningINR: 5_000_000 },
  async run(ctx) {
    const tb = await computeTrialBalance();
    const cash = tb.highlights.cashReceivedBalanceINR;
    const threshold = Number(ctx.limits.lowCashWarningINR ?? 5_000_000);
    const lowCash = cash < threshold;

    // 7-day EMI liquidity check
    const sevenDaysLater = new Date(ctx.simTime.getTime() + 7 * 86_400_000);
    const activeLoans = await Loan.find({ status: 'ACTIVE' }).select('loanCode repaymentSchedule').lean();
    const upcomingEmiAlerts: string[] = [];
    for (const loan of activeLoans) {
      for (const row of loan.repaymentSchedule) {
        if (row.status === 'PENDING' && new Date(row.dueDate) >= ctx.simTime && new Date(row.dueDate) <= sevenDaysLater) {
          if (cash < row.emiINR) {
            upcomingEmiAlerts.push(
              `${loan.loanCode} EMI #${row.installmentNumber} (INR ${row.emiINR.toLocaleString('en-IN')}) due ${new Date(row.dueDate).toISOString().slice(0, 10)} exceeds cash INR ${cash.toLocaleString('en-IN')}`
            );
          }
        }
      }
    }

    const action = !tb.balanced
      ? 'LEDGER_IMBALANCE_ALERT'
      : upcomingEmiAlerts.length > 0
        ? 'EMI_CASH_WARNING'
        : lowCash
          ? 'LOW_CASH_WARNING'
          : 'TREASURY_OK';

    await ctx.log({
      action,
      reason:
        upcomingEmiAlerts.length > 0
          ? `7-day EMI cash alert: ${upcomingEmiAlerts.join('; ')}`
          : `Cash INR ${cash.toLocaleString('en-IN')} | Deferred rev INR ${tb.highlights.deferredTicketRevenueINR.toLocaleString('en-IN')} | Balanced: ${tb.balanced ? 'YES' : 'NO'}.`,
      inputs: { lowCashWarningINR: threshold },
      result: {
        cash,
        deferredRevenue: tb.highlights.deferredTicketRevenueINR,
        balanced: tb.balanced,
        entryCount: tb.entryCount,
        upcomingEmiAlerts,
      },
      status: !tb.balanced ? 'ERROR' : upcomingEmiAlerts.length > 0 || lowCash ? 'WARNING' : 'OK',
      dataLabel: 'SIMULATED',
    });

    return {
      actions: lowCash || !tb.balanced || upcomingEmiAlerts.length > 0 ? 1 : 0,
      summary: `CFO cash INR ${cash.toLocaleString('en-IN')}, emiAlerts=${upcomingEmiAlerts.length}.`,
    };
  },
};
