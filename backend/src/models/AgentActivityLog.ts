import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export interface IAgentActivityLog extends Document {
  tickId: string;
  agent: string;
  action: string;
  reason: string;
  inputs?: Record<string, unknown>;
  result?: Record<string, unknown>;
  status: 'OK' | 'WARNING' | 'ERROR';
  simTime: Date;
  dataLabel: DataLabel;
}

const AgentActivityLogSchema = new Schema<IAgentActivityLog>(
  {
    tickId: { type: String, required: true, index: true },
    agent: { type: String, required: true, index: true },
    action: { type: String, required: true },
    reason: { type: String, required: true },
    inputs: { type: Schema.Types.Mixed },
    result: { type: Schema.Types.Mixed },
    status: { type: String, enum: ['OK', 'WARNING', 'ERROR'], default: 'OK' },
    simTime: { type: Date, required: true, index: true },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'SIMULATED' },
  },
  { timestamps: true }
);

AgentActivityLogSchema.index({ agent: 1, createdAt: -1 });

export const AgentActivityLog = mongoose.model<IAgentActivityLog>('AgentActivityLog', AgentActivityLogSchema);

export interface IAgentControl extends Document {
  agentKey: string;
  name: string;
  role: string;
  paused: boolean;
  limits: Record<string, number | string | boolean>;
  lastRunAt?: Date;
  lastError?: string | null;
  runCount: number;
}

const AgentControlSchema = new Schema<IAgentControl>(
  {
    agentKey: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true },
    role: { type: String, required: true },
    paused: { type: Boolean, default: false },
    limits: { type: Schema.Types.Mixed, default: {} },
    lastRunAt: Date,
    lastError: { type: String, default: null },
    runCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const AgentControl = mongoose.model<IAgentControl>('AgentControl', AgentControlSchema);
