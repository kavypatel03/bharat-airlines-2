import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export interface IDecisionInboxItem extends Document {
  inboxCode: string;
  title: string;
  department: 'FLEET' | 'ROUTES' | 'PRICING' | 'FINANCE' | 'SAFETY' | 'CREW';
  raisedByAgent: string;
  urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  summary: string;
  recommendation: string;
  actionType: 'PUBLISH_ROUTE' | 'LEASE_AIRCRAFT' | 'PURCHASE_AIRCRAFT' | 'SAFETY_ALERT' | 'PRICING_REVIEW';
  actionPayload: Record<string, unknown>;
  bestCaseINR: number;
  expectedCaseINR: number;
  worstCaseINR: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  workflowRunId?: string;
  decidedByName?: string;
  decidedAt?: Date;
  dataLabel: DataLabel;
}

const DecisionInboxSchema = new Schema<IDecisionInboxItem>(
  {
    inboxCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    title: { type: String, required: true },
    department: { type: String, enum: ['FLEET', 'ROUTES', 'PRICING', 'FINANCE', 'SAFETY', 'CREW'], required: true },
    raisedByAgent: { type: String, required: true },
    urgency: { type: String, enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'], default: 'MEDIUM' },
    summary: { type: String, required: true },
    recommendation: { type: String, required: true },
    actionType: {
      type: String,
      enum: ['PUBLISH_ROUTE', 'LEASE_AIRCRAFT', 'PURCHASE_AIRCRAFT', 'SAFETY_ALERT', 'PRICING_REVIEW'],
      required: true,
    },
    actionPayload: { type: Schema.Types.Mixed, default: {} },
    bestCaseINR: { type: Number, default: 0 },
    expectedCaseINR: { type: Number, default: 0 },
    worstCaseINR: { type: Number, default: 0 },
    status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING', index: true },
    workflowRunId: { type: String },
    decidedByName: String,
    decidedAt: Date,
    dataLabel: { type: String, enum: DATA_LABELS, default: 'ESTIMATED' },
  },
  { timestamps: true }
);

export const DecisionInboxItem = mongoose.model<IDecisionInboxItem>('DecisionInboxItem', DecisionInboxSchema);

export interface IMdUpdate {
  at: Date;
  source: string;
  severity: 'INFO' | 'ACTION_REQUIRED' | 'BLOCKED';
  title: string;
  message: string;
  workflowRunId?: string;
  dataLabel: DataLabel;
}

export interface IAutopilotState extends Document {
  singletonKey: string;
  enabled: boolean;
  cycleCount: number;
  totalMlBookings: number;
  lastCycleAt?: Date;
  recentAgentLogs: Array<{
    at: Date;
    agentName: string;
    action: string;
    detail: string;
    dataLabel: DataLabel;
  }>;
  mdUpdates: IMdUpdate[];
}

const AutopilotStateSchema = new Schema<IAutopilotState>(
  {
    singletonKey: { type: String, default: 'AUTOPILOT', unique: true },
    enabled: { type: Boolean, default: true },
    cycleCount: { type: Number, default: 0 },
    totalMlBookings: { type: Number, default: 0 },
    lastCycleAt: Date,
    recentAgentLogs: [
      {
        at: { type: Date, default: Date.now },
        agentName: String,
        action: String,
        detail: String,
        dataLabel: { type: String, enum: DATA_LABELS, default: 'SIMULATED' },
      },
    ],
    mdUpdates: [
      {
        at: { type: Date, default: Date.now },
        source: String,
        severity: { type: String, enum: ['INFO', 'ACTION_REQUIRED', 'BLOCKED'], default: 'INFO' },
        title: String,
        message: String,
        workflowRunId: String,
        dataLabel: { type: String, enum: DATA_LABELS, default: 'MANUAL' },
      },
    ],
  },
  { timestamps: true }
);

export const AutopilotState = mongoose.model<IAutopilotState>('AutopilotState', AutopilotStateSchema);
