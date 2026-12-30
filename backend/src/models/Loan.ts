import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export type LoanStatus = 'APPLIED' | 'APPROVED' | 'APPROVED_WITH_HIGHER_RATE' | 'REJECTED' | 'ACTIVE' | 'PAID_OFF';
export type EmiStatus = 'PENDING' | 'PAID' | 'MISSED';

export interface ILoanRepaymentRow {
  installmentNumber: number;
  dueDate: Date;
  emiINR: number;
  interestINR: number;
  principalINR: number;
  balanceAfterINR: number;
  status: EmiStatus;
  penaltyINR: number;
  paidAt?: Date;
  journalEntryNumber?: number;
}

export interface ILoan extends Document {
  loanCode: string;
  bankName: string;
  purpose: string;
  amountINR: number;
  tenureMonths: number;
  annualRatePct: number;
  collateralDescription: string;
  collateralValueINR: number;
  status: LoanStatus;
  emiINR: number;
  outstandingPrincipalINR: number;
  totalPenaltiesINR: number;
  scoring: {
    dscr: number;
    cashRunwayMonths: number;
    debtToEquity: number;
    collateralCoverage: number;
    missedEmiCount: number;
    score: number;
    reasons: string[];
    hardQuestions: string[];
  };
  disbursedAt?: Date;
  disbursalJournalEntryNumber?: number;
  repaymentSchedule: ILoanRepaymentRow[];
  appliedByName: string;
  acceptedByName?: string;
  dataLabel: DataLabel;
}

const LoanRepaymentRowSchema = new Schema<ILoanRepaymentRow>(
  {
    installmentNumber: { type: Number, required: true },
    dueDate: { type: Date, required: true },
    emiINR: { type: Number, required: true },
    interestINR: { type: Number, required: true },
    principalINR: { type: Number, required: true },
    balanceAfterINR: { type: Number, required: true },
    status: { type: String, enum: ['PENDING', 'PAID', 'MISSED'], default: 'PENDING' },
    penaltyINR: { type: Number, default: 0 },
    paidAt: Date,
    journalEntryNumber: Number,
  },
  { _id: false }
);

const LoanSchema = new Schema<ILoan>(
  {
    loanCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    bankName: { type: String, default: 'State Aviation Finance Bank' },
    purpose: { type: String, required: true },
    amountINR: { type: Number, required: true, min: 1 },
    tenureMonths: { type: Number, required: true, min: 1, max: 240 },
    annualRatePct: { type: Number, required: true, min: 0 },
    collateralDescription: { type: String, required: true },
    collateralValueINR: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['APPLIED', 'APPROVED', 'APPROVED_WITH_HIGHER_RATE', 'REJECTED', 'ACTIVE', 'PAID_OFF'],
      default: 'APPLIED',
      index: true,
    },
    emiINR: { type: Number, default: 0 },
    outstandingPrincipalINR: { type: Number, default: 0 },
    totalPenaltiesINR: { type: Number, default: 0 },
    scoring: {
      dscr: { type: Number, default: 0 },
      cashRunwayMonths: { type: Number, default: 0 },
      debtToEquity: { type: Number, default: 0 },
      collateralCoverage: { type: Number, default: 0 },
      missedEmiCount: { type: Number, default: 0 },
      score: { type: Number, default: 0 },
      reasons: { type: [String], default: [] },
      hardQuestions: { type: [String], default: [] },
    },
    disbursedAt: Date,
    disbursalJournalEntryNumber: Number,
    repaymentSchedule: { type: [LoanRepaymentRowSchema], default: [] },
    appliedByName: { type: String, required: true },
    acceptedByName: String,
    dataLabel: { type: String, enum: DATA_LABELS, default: 'MANUAL' },
  },
  { timestamps: true }
);

export const Loan = mongoose.model<ILoan>('Loan', LoanSchema);
