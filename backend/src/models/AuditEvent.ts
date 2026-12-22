import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export interface IAuditEvent extends Document {
  eventNumber: number;
  simDate: Date;
  wallTimestamp: Date;
  actorUserId?: mongoose.Types.ObjectId;
  actorRole: string;
  actorName: string;
  module: string;
  action: string;
  entityType?: string;
  entityId?: string;
  reason: string;
  outcome: 'SUCCESS' | 'BLOCKED' | 'FAILED' | 'RETRIED';
  details?: Record<string, unknown>;
  correctionOfId?: mongoose.Types.ObjectId;
  dataLabel: DataLabel;
}

const AuditEventSchema = new Schema<IAuditEvent>(
  {
    eventNumber: { type: Number, required: true, unique: true, immutable: true },
    simDate: { type: Date, required: true, immutable: true, index: true },
    wallTimestamp: { type: Date, default: Date.now, immutable: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', immutable: true },
    actorRole: { type: String, required: true, immutable: true },
    actorName: { type: String, required: true, immutable: true },
    module: { type: String, required: true, immutable: true, index: true },
    action: { type: String, required: true, immutable: true },
    entityType: { type: String, immutable: true },
    entityId: { type: String, immutable: true, index: true },
    reason: { type: String, required: true, immutable: true },
    outcome: { type: String, enum: ['SUCCESS', 'BLOCKED', 'FAILED', 'RETRIED'], required: true, immutable: true },
    details: { type: Schema.Types.Mixed, immutable: true },
    correctionOfId: { type: Schema.Types.ObjectId, ref: 'AuditEvent', immutable: true },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'MANUAL', immutable: true },
  },
  { timestamps: false }
);

function rejectMutation() {
  throw new Error('Audit events are immutable. Create a linked correction entry instead.');
}
AuditEventSchema.pre('findOneAndUpdate', rejectMutation);
AuditEventSchema.pre('updateOne', rejectMutation);
AuditEventSchema.pre('updateMany', rejectMutation);
AuditEventSchema.pre('deleteOne', rejectMutation);
AuditEventSchema.pre('deleteMany', rejectMutation);
AuditEventSchema.pre('findOneAndDelete', rejectMutation);

export const AuditEvent = mongoose.model<IAuditEvent>('AuditEvent', AuditEventSchema);
