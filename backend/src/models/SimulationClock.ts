import mongoose, { Schema, type Document } from 'mongoose';

export type ClockMode = 'PAUSED' | 'REAL_TIME' | 'FAST_FORWARD';

export interface ISimulationClock extends Document {
  singletonKey: string;
  simTime: Date;
  mode: ClockMode;
  speedMultiplier: number;
  lastUpdatedWallTime: Date;
  notes?: string;
}

const SimulationClockSchema = new Schema<ISimulationClock>(
  {
    singletonKey: { type: String, default: 'GLOBAL_CLOCK', unique: true },
    simTime: { type: Date, required: true },
    mode: { type: String, enum: ['PAUSED', 'REAL_TIME', 'FAST_FORWARD'], default: 'PAUSED' },
    speedMultiplier: { type: Number, default: 1, min: 1 },
    lastUpdatedWallTime: { type: Date, default: Date.now },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

export const SimulationClock = mongoose.model<ISimulationClock>('SimulationClock', SimulationClockSchema);
