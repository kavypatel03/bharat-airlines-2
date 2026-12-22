import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export const READINESS_STATUSES = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'WAITING_FOR_AUTHORITY',
  'BLOCKED',
  'READY_FOR_REVIEW',
  'APPROVED',
] as const;
export type ReadinessStatus = (typeof READINESS_STATUSES)[number];

export const READINESS_CATEGORIES = [
  'COMPANY_OWNERSHIP',
  'DGCA_AOC',
  'POST_HOLDERS',
  'MANUALS_SMS_ERP',
  'AIRCRAFT_DOCS',
  'ROUTES_SLOTS_CONTRACTS',
  'SYSTEMS_READINESS',
  'TRIALS_AND_SIGNOFF',
] as const;
export type ReadinessCategory = (typeof READINESS_CATEGORIES)[number];

export interface IReadinessItem extends Document {
  itemCode: string;
  category: ReadinessCategory;
  title: string;
  description: string;
  mandatory: boolean;
  status: ReadinessStatus;
  ownerName: string;
  ownerRole: string;
  dueDate?: Date;
  evidenceFileRef?: string;
  evidenceVerified: boolean;
  sourceRef: string;
  expiryDate?: Date;
  reviewerName?: string;
  reviewedAt?: Date;
  planningAssumption: boolean;
  dataLabel: DataLabel;
  history: Array<{
    at: Date;
    actorName: string;
    actorRole: string;
    fromStatus: string;
    toStatus: string;
    note: string;
  }>;
}

const ReadinessItemSchema = new Schema<IReadinessItem>(
  {
    itemCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    category: { type: String, enum: READINESS_CATEGORIES, required: true, index: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    mandatory: { type: Boolean, default: true },
    status: { type: String, enum: READINESS_STATUSES, default: 'NOT_STARTED', index: true },
    ownerName: { type: String, required: true },
    ownerRole: { type: String, required: true },
    dueDate: { type: Date },
    evidenceFileRef: { type: String },
    evidenceVerified: { type: Boolean, default: false },
    sourceRef: { type: String, required: true },
    expiryDate: { type: Date },
    reviewerName: { type: String },
    reviewedAt: { type: Date },
    planningAssumption: { type: Boolean, default: true },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'UNVERIFIED' },
    history: [
      {
        at: { type: Date, default: Date.now },
        actorName: String,
        actorRole: String,
        fromStatus: String,
        toStatus: String,
        note: String,
      },
    ],
  },
  { timestamps: true }
);

export const ReadinessItem = mongoose.model<IReadinessItem>('ReadinessItem', ReadinessItemSchema);

export interface ICommercialLaunchState extends Document {
  singletonKey: string;
  commercialOperationsStarted: boolean;
  startedAt?: Date;
  startedByName?: string;
  legalDisclaimer: string;
  lastGateCheckAt?: Date;
  lastGatePassed: boolean;
  lastGateBlockers: string[];
}

const CommercialLaunchStateSchema = new Schema<ICommercialLaunchState>(
  {
    singletonKey: { type: String, default: 'LAUNCH_GATE', unique: true },
    commercialOperationsStarted: { type: Boolean, default: false },
    startedAt: { type: Date },
    startedByName: { type: String },
    legalDisclaimer: {
      type: String,
      default:
        'This simulator does not provide legal certification. A qualified aviation lawyer and aviation consultants must validate all AOC and launch requirements.',
    },
    lastGateCheckAt: { type: Date },
    lastGatePassed: { type: Boolean, default: false },
    lastGateBlockers: { type: [String], default: [] },
  },
  { timestamps: true }
);

export const CommercialLaunchState = mongoose.model<ICommercialLaunchState>(
  'CommercialLaunchState',
  CommercialLaunchStateSchema
);
