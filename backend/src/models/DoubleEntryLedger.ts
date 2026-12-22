import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';

export interface IChartAccount extends Document {
  code: string;
  name: string;
  type: AccountType;
  normalBalance: 'DEBIT' | 'CREDIT';
  description: string;
  active: boolean;
}

const ChartAccountSchema = new Schema<IChartAccount>(
  {
    code: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'], required: true },
    normalBalance: { type: String, enum: ['DEBIT', 'CREDIT'], required: true },
    description: { type: String, default: '' },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const ChartAccount = mongoose.model<IChartAccount>('ChartAccount', ChartAccountSchema);

export interface IJournalLine {
  accountCode: string;
  accountName: string;
  debitINR: number;
  creditINR: number;
  memo?: string;
}

export interface IJournalEntry extends Document {
  entryNumber: number;
  simDate: Date;
  wallTimestamp: Date;
  description: string;
  sourceModule: string;
  referenceType?: string;
  referenceId?: string;
  currency: string;
  exchangeRateToINR: number;
  lines: IJournalLine[];
  totalDebitINR: number;
  totalCreditINR: number;
  postedByUserId?: mongoose.Types.ObjectId;
  postedByRole: string;
  postedByName: string;
  dataLabel: DataLabel;
  reversalOfEntryNumber?: number;
  isReversal: boolean;
}

const JournalLineSchema = new Schema<IJournalLine>(
  {
    accountCode: { type: String, required: true },
    accountName: { type: String, required: true },
    debitINR: { type: Number, required: true, min: 0 },
    creditINR: { type: Number, required: true, min: 0 },
    memo: { type: String },
  },
  { _id: false }
);

const JournalEntrySchema = new Schema<IJournalEntry>(
  {
    entryNumber: { type: Number, required: true, unique: true, immutable: true },
    simDate: { type: Date, required: true, immutable: true, index: true },
    wallTimestamp: { type: Date, default: Date.now, immutable: true },
    description: { type: String, required: true, immutable: true },
    sourceModule: { type: String, required: true, immutable: true, index: true },
    referenceType: { type: String, immutable: true },
    referenceId: { type: String, immutable: true, index: true },
    currency: { type: String, default: 'INR', immutable: true },
    exchangeRateToINR: { type: Number, default: 1, immutable: true },
    lines: { type: [JournalLineSchema], required: true, immutable: true },
    totalDebitINR: { type: Number, required: true, immutable: true },
    totalCreditINR: { type: Number, required: true, immutable: true },
    postedByUserId: { type: Schema.Types.ObjectId, ref: 'User', immutable: true },
    postedByRole: { type: String, required: true, immutable: true },
    postedByName: { type: String, required: true, immutable: true },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'SIMULATED', immutable: true },
    reversalOfEntryNumber: { type: Number, immutable: true, index: true },
    isReversal: { type: Boolean, default: false, immutable: true },
  },
  { timestamps: false }
);

JournalEntrySchema.pre('validate', function () {
  const sumDebit = this.lines.reduce((acc, l) => acc + Math.round((l.debitINR || 0) * 100), 0);
  const sumCredit = this.lines.reduce((acc, l) => acc + Math.round((l.creditINR || 0) * 100), 0);
  if (this.lines.length < 2) {
    throw new Error('Journal entry must contain at least two lines.');
  }
  if (sumDebit <= 0 || sumDebit !== sumCredit) {
    throw new Error(`Double-entry imbalance: debits (${sumDebit / 100}) must equal credits (${sumCredit / 100}).`);
  }
  this.totalDebitINR = sumDebit / 100;
  this.totalCreditINR = sumCredit / 100;
});

// Prevent silent deletion or mutation of posted entries (Prompt 3.8).
function rejectMutation() {
  throw new Error('Posted journal entries are immutable. Use a linked reversal entry instead.');
}
JournalEntrySchema.pre('findOneAndUpdate', rejectMutation);
JournalEntrySchema.pre('updateOne', rejectMutation);
JournalEntrySchema.pre('updateMany', rejectMutation);
JournalEntrySchema.pre('deleteOne', rejectMutation);
JournalEntrySchema.pre('deleteMany', rejectMutation);
JournalEntrySchema.pre('findOneAndDelete', rejectMutation);

export const JournalEntry = mongoose.model<IJournalEntry>('JournalEntry', JournalEntrySchema);
