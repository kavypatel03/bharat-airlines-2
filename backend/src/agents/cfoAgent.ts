import { computeTrialBalance } from '../core/doubleEntryEngine';
import type { AirlineAgent } from './types';

export const cfoAgent: AirlineAgent = {
  key: 'cfo',
  name: 'Treasury & CFO Agent',
  role: 'Tracks real cash balance, deferred ticket revenue, trial balance integrity, and low-cash warnings',
  defaultLimits: { lowCashWarningINR: 5_000_000 },
  async run(ctx) {
    const tb = await computeTrialBalance();
    const cash = tb.highlights.cashReceivedBalanceINR;
    const threshold = Number(ctx.limits.lowCashWarningINR ?? 5_000_000);
    const lowCash = cash < threshold;

    await ctx.log({
      action: !tb.balanced ? 'LEDGER_IMBALANCE_ALERT' : lowCash ? 'LOW_CASH_WARNING' : 'TREASURY_OK',
      reason: `Cash INR ${cash.toLocaleString('en-IN')} | Deferred rev INR ${tb.highlights.deferredTicketRevenueINR.toLocaleString('en-IN')} | Balanced: ${tb.balanced ? 'YES' : 'NO'}.`,
      inputs: { lowCashWarningINR: threshold },
      result: { cash, deferredRevenue: tb.highlights.deferredTicketRevenueINR, balanced: tb.balanced, entryCount: tb.entryCount },
      status: !tb.balanced ? 'ERROR' : lowCash ? 'WARNING' : 'OK',
      dataLabel: 'SIMULATED',
    });

    return { actions: lowCash || !tb.balanced ? 1 : 0, summary: `CFO cash INR ${cash.toLocaleString('en-IN')}, balanced=${tb.balanced}.` };
  },
};
