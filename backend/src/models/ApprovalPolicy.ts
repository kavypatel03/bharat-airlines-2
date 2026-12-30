import mongoose, { Schema, type Document } from 'mongoose';

export type PolicyActionCategory =
  | 'BUY_AIRCRAFT'
  | 'LEASE_AIRCRAFT'
  | 'SELL_AIRCRAFT'
  | 'LOAN'
  | 'NEW_INTL_ROUTE_OR_HUB'
  | 'PARTNER_CONTRACT'
  | 'EXPENSE'
  | 'HIRING_PLAN'
  | 'PRICE_STRATEGY_CHANGE'
  | 'COMPLIANCE_FLAGGED'
  | 'SINGLE_CREW_HIRE'
  | 'ROSTER_CHANGE'
  | 'RETIRE_AIRCRAFT_PAST_LIFE_LIMIT'
  | 'AIRCRAFT_SWAP';

export interface IApprovalPolicy extends Document {
  singletonKey: string;
  requireMdForAircraftBuyLeaseSell: boolean;
  requireMdForLoans: boolean;
  requireMdForNewIntlRouteOrHub: boolean;
  requireMdForPriceStrategyChange: boolean;
  requireMdForComplianceFlagged: boolean;
  contractValueLimitINR: number;
  expenseLimitINR: number;
  hiringPlanHeadcountLimit: number;
  updatedByName?: string;
}

const ApprovalPolicySchema = new Schema<IApprovalPolicy>(
  {
    singletonKey: { type: String, default: 'DEFAULT', unique: true },
    requireMdForAircraftBuyLeaseSell: { type: Boolean, default: true },
    requireMdForLoans: { type: Boolean, default: true },
    requireMdForNewIntlRouteOrHub: { type: Boolean, default: true },
    requireMdForPriceStrategyChange: { type: Boolean, default: true },
    requireMdForComplianceFlagged: { type: Boolean, default: true },
    contractValueLimitINR: { type: Number, default: 2_500_000, min: 0 },
    expenseLimitINR: { type: Number, default: 500_000, min: 0 },
    hiringPlanHeadcountLimit: { type: Number, default: 5, min: 1 },
    updatedByName: String,
  },
  { timestamps: true }
);

export const ApprovalPolicy = mongoose.model<IApprovalPolicy>('ApprovalPolicy', ApprovalPolicySchema);

export async function ensureApprovalPolicy(): Promise<IApprovalPolicy> {
  return ApprovalPolicy.findOneAndUpdate(
    { singletonKey: 'DEFAULT' },
    { $setOnInsert: { singletonKey: 'DEFAULT' } },
    { upsert: true, returnDocument: 'after' }
  );
}

export async function evaluateApprovalRequirement(input: {
  category: PolicyActionCategory;
  amountINR?: number;
  headcount?: number;
}): Promise<{ needsApproval: boolean; reason: string }> {
  const policy = await ensureApprovalPolicy();
  const amount = input.amountINR ?? 0;
  const headcount = input.headcount ?? 1;

  switch (input.category) {
    case 'BUY_AIRCRAFT':
    case 'LEASE_AIRCRAFT':
    case 'SELL_AIRCRAFT':
      return {
        needsApproval: policy.requireMdForAircraftBuyLeaseSell,
        reason: policy.requireMdForAircraftBuyLeaseSell
          ? 'Aircraft buy/lease/sell always requires MD approval.'
          : 'Auto-approved by policy.',
      };
    case 'LOAN':
      return {
        needsApproval: policy.requireMdForLoans,
        reason: policy.requireMdForLoans ? 'New loan commitment requires MD approval.' : 'Auto-approved by policy.',
      };
    case 'NEW_INTL_ROUTE_OR_HUB':
      return {
        needsApproval: policy.requireMdForNewIntlRouteOrHub,
        reason: policy.requireMdForNewIntlRouteOrHub
          ? 'New international route or hub requires MD approval.'
          : 'Auto-approved by policy.',
      };
    case 'PARTNER_CONTRACT':
      return amount > policy.contractValueLimitINR
        ? {
            needsApproval: true,
            reason: `Contract value INR ${amount.toLocaleString('en-IN')} exceeds limit INR ${policy.contractValueLimitINR.toLocaleString('en-IN')}.`,
          }
        : {
            needsApproval: false,
            reason: `Contract value INR ${amount.toLocaleString('en-IN')} is within auto-approval limit.`,
          };
    case 'EXPENSE':
      return amount > policy.expenseLimitINR
        ? {
            needsApproval: true,
            reason: `Expense INR ${amount.toLocaleString('en-IN')} exceeds limit INR ${policy.expenseLimitINR.toLocaleString('en-IN')}.`,
          }
        : {
            needsApproval: false,
            reason: `Small expense INR ${amount.toLocaleString('en-IN')} runs automatically as an MD update.`,
          };
    case 'HIRING_PLAN':
      return headcount > policy.hiringPlanHeadcountLimit
        ? {
            needsApproval: true,
            reason: `Hiring plan of ${headcount} exceeds headcount limit (${policy.hiringPlanHeadcountLimit}).`,
          }
        : {
            needsApproval: false,
            reason: `Hiring of ${headcount} is within autonomous limit (${policy.hiringPlanHeadcountLimit}).`,
          };
    case 'PRICE_STRATEGY_CHANGE':
      return {
        needsApproval: policy.requireMdForPriceStrategyChange,
        reason: policy.requireMdForPriceStrategyChange
          ? 'Price strategy change requires MD approval.'
          : 'Auto-approved by policy.',
      };
    case 'COMPLIANCE_FLAGGED':
      return {
        needsApproval: policy.requireMdForComplianceFlagged,
        reason: policy.requireMdForComplianceFlagged
          ? 'Compliance-flagged item requires MD approval.'
          : 'Auto-approved by policy.',
      };
    // Routine actions never create MD inbox items
    case 'SINGLE_CREW_HIRE':
    case 'ROSTER_CHANGE':
    case 'RETIRE_AIRCRAFT_PAST_LIFE_LIMIT':
    case 'AIRCRAFT_SWAP':
      return {
        needsApproval: false,
        reason: `${input.category} runs automatically and posts an MD update (no approval needed).`,
      };
  }
}
