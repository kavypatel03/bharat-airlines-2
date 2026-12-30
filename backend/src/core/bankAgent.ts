import { Loan } from '../models/Loan';
import { AircraftTail } from '../models/Airworthiness';
import { computeTrialBalance } from './doubleEntryEngine';

export interface BankDecision {
  decision: 'APPROVED' | 'APPROVED_WITH_HIGHER_RATE' | 'REJECTED';
  annualRatePct: number;
  score: number;
  dscr: number;
  cashRunwayMonths: number;
  debtToEquity: number;
  collateralCoverage: number;
  missedEmiCount: number;
  reasons: string[];
  hardQuestions: string[];
}

export async function scoreLoanApplication(input: {
  amountINR: number;
  tenureMonths: number;
  collateralValueINR: number;
  monthlyOperatingSurplusINR?: number;
}): Promise<BankDecision> {
  const tb = await computeTrialBalance();
  const cashINR = Math.max(0, tb.highlights.cashReceivedBalanceINR);
  const existingDebtINR = Math.max(
    0,
    tb.rows.find((r) => r.code === '2500')?.netBalanceINR ?? 0
  );
  const equityINR = Math.max(
    1,
    tb.rows.find((r) => r.code === '3010')?.netBalanceINR ?? 1
  );

  // Missed EMIs history
  const activeLoans = await Loan.find().select('repaymentSchedule').lean();
  let missedEmiCount = 0;
  for (const l of activeLoans) {
    missedEmiCount += l.repaymentSchedule.filter((r) => r.status === 'MISSED').length;
  }

  // Aircraft fleet value as backup collateral info
  const tailCount = await AircraftTail.countDocuments({ operationalStatus: { $ne: 'RETIRED' } });

  const estBaseRatePct = 9.5;
  const r = estBaseRatePct / 1200;
  const pow = Math.pow(1 + r, input.tenureMonths);
  const estEmi = Math.round((input.amountINR * r * pow) / Math.max(1e-9, pow - 1));

  // Deterministic underwriting ratios
  const monthlyBurnEstimate = Math.max(1, estEmi * 1.5);
  const cashRunwayMonths = Math.round((cashINR / monthlyBurnEstimate) * 10) / 10;
  const monthlySurplus = input.monthlyOperatingSurplusINR ?? Math.max(estEmi * 1.25, tb.highlights.flownPassengerRevenueINR * 0.2);
  const dscr = Math.round((monthlySurplus / Math.max(1, estEmi)) * 100) / 100;
  const debtToEquity = Math.round(((existingDebtINR + input.amountINR) / equityINR) * 100) / 100;
  const collateralCoverage = Math.round((input.collateralValueINR / Math.max(1, input.amountINR)) * 100) / 100;

  let score = 100;
  const reasons: string[] = [];
  const hardQuestions: string[] = [];

  if (missedEmiCount > 0) {
    score -= Math.min(45, missedEmiCount * 20);
    reasons.push(`${missedEmiCount} previously missed EMI(s) lower creditworthiness.`);
    hardQuestions.push('What caused the previous missed EMI(s), and how will treasury prevent a repeat?');
  } else {
    reasons.push('Clean EMI repayment history (0 missed installments).');
  }

  if (collateralCoverage >= 1.2) {
    reasons.push(`Strong collateral coverage (${collateralCoverage}x).`);
  } else if (collateralCoverage >= 0.8) {
    score -= 15;
    reasons.push(`Moderate collateral coverage (${collateralCoverage}x; bank prefers ≥ 1.2x).`);
    hardQuestions.push('Can you pledge additional aircraft equity or cash reserve as collateral?');
  } else {
    score -= 35;
    reasons.push(`Weak collateral coverage (${collateralCoverage}x < 0.8x).`);
    hardQuestions.push('What tangible asset backs this loan if load factors drop 25%?');
  }

  if (dscr < 1.0) {
    score -= 30;
    reasons.push(`Debt service coverage ratio ${dscr} is below 1.0x.`);
    hardQuestions.push('How will monthly EMI be serviced before new routes reach break-even?');
  } else if (dscr < 1.3) {
    score -= 10;
    reasons.push(`Tight DSCR (${dscr}x).`);
  } else {
    reasons.push(`Healthy DSCR (${dscr}x).`);
  }

  if (cashRunwayMonths < 2) {
    score -= 20;
    reasons.push(`Cash runway is ${cashRunwayMonths} months (low liquidity buffer).`);
    hardQuestions.push('What is your contingency plan if jet fuel rises 15% over the next quarter?');
  }

  if (debtToEquity > 4) {
    score -= 15;
    reasons.push(`High projected debt-to-equity ratio (${debtToEquity}x).`);
  }

  if (tailCount === 0) {
    hardQuestions.push('Do you have signed lease or purchase agreements for your initial fleet?');
  }

  score = Math.max(0, Math.min(100, score));

  if (score >= 75) {
    return {
      decision: 'APPROVED',
      annualRatePct: 9.5,
      score,
      dscr,
      cashRunwayMonths,
      debtToEquity,
      collateralCoverage,
      missedEmiCount,
      reasons,
      hardQuestions,
    };
  }
  if (score >= 45) {
    return {
      decision: 'APPROVED_WITH_HIGHER_RATE',
      annualRatePct: 12.75,
      score,
      dscr,
      cashRunwayMonths,
      debtToEquity,
      collateralCoverage,
      missedEmiCount,
      reasons,
      hardQuestions,
    };
  }
  return {
    decision: 'REJECTED',
    annualRatePct: 0,
    score,
    dscr,
    cashRunwayMonths,
    debtToEquity,
    collateralCoverage,
    missedEmiCount,
    reasons,
    hardQuestions,
  };
}
