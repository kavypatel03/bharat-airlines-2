import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export interface IHazardReport extends Document {
  reportCode: string;
  reporterRole: string;
  reporterName: string; // Stored as 'CONFIDENTIAL' when confidential=true
  confidential: boolean;
  nonPunitiveRequested: boolean;
  stationOrRoute: string;
  category: 'FLIGHT_OPS' | 'MAINTENANCE' | 'GROUND_OPS' | 'CABIN' | 'SECURITY' | 'WEATHER' | 'CUSTOMER' | 'OTHER';
  description: string;
  severity: number; // 1-5
  likelihood: number; // 1-5
  riskScore: number; // severity * likelihood (1-25)
  riskOwner: string;
  status: 'OPEN' | 'UNDER_INVESTIGATION' | 'CAPA_ASSIGNED' | 'CLOSED';
  correctionOfReportCode?: string;
  occurredAt: Date;
  dataLabel: DataLabel;
}

const HazardReportSchema = new Schema<IHazardReport>(
  {
    reportCode: { type: String, required: true, unique: true, uppercase: true, trim: true, immutable: true },
    reporterRole: { type: String, required: true, immutable: true },
    reporterName: { type: String, required: true, immutable: true },
    confidential: { type: Boolean, default: false, immutable: true },
    nonPunitiveRequested: { type: Boolean, default: true, immutable: true },
    stationOrRoute: { type: String, required: true, immutable: true },
    category: {
      type: String,
      enum: ['FLIGHT_OPS', 'MAINTENANCE', 'GROUND_OPS', 'CABIN', 'SECURITY', 'WEATHER', 'CUSTOMER', 'OTHER'],
      required: true,
      immutable: true,
    },
    description: { type: String, required: true, immutable: true },
    severity: { type: Number, min: 1, max: 5, required: true, immutable: true },
    likelihood: { type: Number, min: 1, max: 5, required: true, immutable: true },
    riskScore: { type: Number, min: 1, max: 25, required: true, immutable: true },
    riskOwner: { type: String, required: true, immutable: true },
    status: {
      type: String,
      enum: ['OPEN', 'UNDER_INVESTIGATION', 'CAPA_ASSIGNED', 'CLOSED'],
      default: 'OPEN',
      immutable: true,
    },
    correctionOfReportCode: { type: String, immutable: true },
    occurredAt: { type: Date, default: Date.now, immutable: true },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'MANUAL', immutable: true },
  },
  { timestamps: false }
);

// Prompt 3.2: Safety reports must NEVER be edited or deleted. Corrections are added as linked entries.
function rejectHazardMutation() {
  throw new Error('Safety hazard reports are immutable. Submit a linked correction report instead.');
}
HazardReportSchema.pre('findOneAndUpdate', rejectHazardMutation);
HazardReportSchema.pre('updateOne', rejectHazardMutation);
HazardReportSchema.pre('updateMany', rejectHazardMutation);
HazardReportSchema.pre('deleteOne', rejectHazardMutation);
HazardReportSchema.pre('deleteMany', rejectHazardMutation);
HazardReportSchema.pre('findOneAndDelete', rejectHazardMutation);

export const HazardReport = mongoose.model<IHazardReport>('HazardReport', HazardReportSchema);

export interface ICapaAction extends Document {
  capaCode: string;
  hazardReportCode: string;
  rootCauseSummary: string;
  actionDescription: string;
  ownerName: string;
  dueDate: Date;
  status: 'OPEN' | 'IN_PROGRESS' | 'VERIFIED_EFFECTIVE' | 'OVERDUE';
  effectivenessCheckNote?: string;
}

const CapaActionSchema = new Schema<ICapaAction>(
  {
    capaCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    hazardReportCode: { type: String, required: true, uppercase: true, trim: true },
    rootCauseSummary: { type: String, required: true },
    actionDescription: { type: String, required: true },
    ownerName: { type: String, required: true },
    dueDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ['OPEN', 'IN_PROGRESS', 'VERIFIED_EFFECTIVE', 'OVERDUE'],
      default: 'OPEN',
    },
    effectivenessCheckNote: { type: String },
  },
  { timestamps: true }
);

export const CapaAction = mongoose.model<ICapaAction>('CapaAction', CapaActionSchema);

export interface ISafetyIndicator extends Document {
  code: string;
  name: string;
  currentValue: number;
  targetValue: number;
  unit: string;
  period: string;
  dataLabel: DataLabel;
}

const SafetyIndicatorSchema = new Schema<ISafetyIndicator>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true },
    currentValue: { type: Number, required: true },
    targetValue: { type: Number, required: true },
    unit: { type: String, required: true },
    period: { type: String, required: true },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'ESTIMATED' },
  },
  { timestamps: true }
);

export const SafetyIndicator = mongoose.model<ISafetyIndicator>('SafetyIndicator', SafetyIndicatorSchema);
