import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export type WorkflowStepStatus = 'PENDING' | 'DONE' | 'BLOCKED' | 'FAILED';

export interface IWorkflowStep {
  name: string;
  agent: string;
  status: WorkflowStepStatus;
  message: string;
  startedAt?: Date;
  finishedAt?: Date;
  data?: Record<string, unknown>;
}

export interface IWorkflowRun extends Document {
  runId: string;
  type: 'LEASE_AIRCRAFT' | 'PURCHASE_AIRCRAFT' | 'PUBLISH_ROUTE';
  trigger: string; // DecisionInboxItem.inboxCode
  overallStatus: 'RUNNING' | 'COMPLETED' | 'COMPLETED_WITH_BLOCKERS' | 'FAILED';
  steps: IWorkflowStep[];
  routeIdeaCode?: string;
  startedByName: string;
  startedByRole: string;
  startedAt: Date;
  finishedAt?: Date;
  dataLabel: DataLabel;
}

const WorkflowStepSchema = new Schema<IWorkflowStep>(
  {
    name: { type: String, required: true },
    agent: { type: String, required: true },
    status: { type: String, enum: ['PENDING', 'DONE', 'BLOCKED', 'FAILED'], default: 'PENDING' },
    message: { type: String, default: '' },
    startedAt: Date,
    finishedAt: Date,
    data: { type: Schema.Types.Mixed },
  },
  { _id: false }
);

const WorkflowRunSchema = new Schema<IWorkflowRun>(
  {
    runId: { type: String, required: true, unique: true, uppercase: true, trim: true },
    type: { type: String, enum: ['LEASE_AIRCRAFT', 'PURCHASE_AIRCRAFT', 'PUBLISH_ROUTE'], required: true, index: true },
    trigger: { type: String, required: true, uppercase: true, trim: true, index: true },
    overallStatus: {
      type: String,
      enum: ['RUNNING', 'COMPLETED', 'COMPLETED_WITH_BLOCKERS', 'FAILED'],
      default: 'RUNNING',
    },
    steps: { type: [WorkflowStepSchema], default: [] },
    routeIdeaCode: { type: String },
    startedByName: { type: String, required: true },
    startedByRole: { type: String, required: true },
    startedAt: { type: Date, default: Date.now },
    finishedAt: Date,
    dataLabel: { type: String, enum: DATA_LABELS, default: 'MANUAL' },
  },
  { timestamps: true }
);

export const WorkflowRun = mongoose.model<IWorkflowRun>('WorkflowRun', WorkflowRunSchema);
