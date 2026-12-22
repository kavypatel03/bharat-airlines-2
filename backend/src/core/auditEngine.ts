import mongoose from 'mongoose';
import { AuditEvent, type IAuditEvent } from '../models/AuditEvent';
import { SimulationClock } from '../models/SimulationClock';
import type { DataLabel } from '../models/DataSource';

export async function recordAuditEvent(input: {
  actorUserId?: string;
  actorRole: string;
  actorName: string;
  module: string;
  action: string;
  entityType?: string;
  entityId?: string;
  reason: string;
  outcome: 'SUCCESS' | 'BLOCKED' | 'FAILED' | 'RETRIED';
  details?: Record<string, unknown>;
  correctionOfId?: string;
  dataLabel?: DataLabel;
  simDate?: Date;
}): Promise<IAuditEvent> {
  const last = await AuditEvent.findOne().sort({ eventNumber: -1 }).select('eventNumber').lean();
  const eventNumber = (last?.eventNumber ?? 5000) + 1;
  const clock = input.simDate
    ? { simTime: input.simDate }
    : await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).select('simTime').lean();

  return AuditEvent.create({
    eventNumber,
    simDate: clock?.simTime ?? new Date(),
    actorUserId: input.actorUserId ? new mongoose.Types.ObjectId(input.actorUserId) : undefined,
    actorRole: input.actorRole,
    actorName: input.actorName,
    module: input.module,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    reason: input.reason,
    outcome: input.outcome,
    details: input.details,
    correctionOfId: input.correctionOfId ? new mongoose.Types.ObjectId(input.correctionOfId) : undefined,
    dataLabel: input.dataLabel ?? 'MANUAL',
  });
}
