import mongoose, { Schema, type Document } from 'mongoose';

export interface IIdempotencyRecord extends Document {
  key: string;
  route: string;
  method: string;
  requestHash: string;
  statusCode: number;
  responseBody: unknown;
  createdAt: Date;
}

const IdempotencyRecordSchema = new Schema<IIdempotencyRecord>({
  key: { type: String, required: true },
  route: { type: String, required: true },
  method: { type: String, required: true },
  requestHash: { type: String, required: true },
  statusCode: { type: Number, required: true },
  responseBody: { type: Schema.Types.Mixed, required: true },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 7 }, // 7 days TTL
});

IdempotencyRecordSchema.index({ key: 1, route: 1, method: 1 }, { unique: true });

export const IdempotencyRecord = mongoose.model<IIdempotencyRecord>('IdempotencyRecord', IdempotencyRecordSchema);
