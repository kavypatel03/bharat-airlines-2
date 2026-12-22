import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export interface IFreeTierCost extends Document {
  serviceKey: string;
  serviceName: string;
  category: 'HOSTING' | 'DATABASE' | 'MESSAGING' | 'MAPS' | 'PAYMENTS' | 'SECURITY' | 'AVIATION_DATA' | 'REGULATORY' | 'STAFFING';
  tierType: 'GENUINELY_FREE' | 'FREE_TIER_MAY_BECOME_PAID' | 'PAID_LICENCE_REQUIRED';
  freeLimitSummary: string;
  currentUsagePct: number; // 0-100
  warningThresholdPct: number;
  estimatedMonthlyProductionINR: number;
  commercialUsePermittedOnFreeTier: boolean;
  dataLabel: DataLabel;
  notes: string;
}

const FreeTierCostSchema = new Schema<IFreeTierCost>(
  {
    serviceKey: { type: String, required: true, unique: true, uppercase: true, trim: true },
    serviceName: { type: String, required: true },
    category: {
      type: String,
      enum: ['HOSTING', 'DATABASE', 'MESSAGING', 'MAPS', 'PAYMENTS', 'SECURITY', 'AVIATION_DATA', 'REGULATORY', 'STAFFING'],
      required: true,
    },
    tierType: {
      type: String,
      enum: ['GENUINELY_FREE', 'FREE_TIER_MAY_BECOME_PAID', 'PAID_LICENCE_REQUIRED'],
      required: true,
    },
    freeLimitSummary: { type: String, required: true },
    currentUsagePct: { type: Number, min: 0, max: 100, default: 0 },
    warningThresholdPct: { type: Number, min: 1, max: 100, default: 80 },
    estimatedMonthlyProductionINR: { type: Number, min: 0, default: 0 },
    commercialUsePermittedOnFreeTier: { type: Boolean, default: false },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'ESTIMATED' },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

export const FreeTierCost = mongoose.model<IFreeTierCost>('FreeTierCost', FreeTierCostSchema);
