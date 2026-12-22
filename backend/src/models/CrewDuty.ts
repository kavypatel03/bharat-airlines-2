import mongoose, { Schema, type Document } from 'mongoose';

export interface IRosterAssignmentCheck extends Document {
  rosterCode: string;
  flightNumber: string;
  crewMemberName: string;
  role: 'CAPTAIN' | 'FIRST_OFFICER' | 'CABIN_CREW';
  aircraftModel: string;
  ratedModels: string[];
  plannedDutyHours: number;
  maxAllowedDutyHours: number;
  restHoursBeforeDuty: number;
  minRequiredRestHours: number;
  medicalValidUntil: Date;
  licenceValidUntil: Date;
  approved: boolean;
  violations: string[];
  checkedAt: Date;
}

const RosterAssignmentCheckSchema = new Schema<IRosterAssignmentCheck>(
  {
    rosterCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    flightNumber: { type: String, required: true, uppercase: true, trim: true },
    crewMemberName: { type: String, required: true },
    role: { type: String, enum: ['CAPTAIN', 'FIRST_OFFICER', 'CABIN_CREW'], required: true },
    aircraftModel: { type: String, required: true },
    ratedModels: { type: [String], default: [] },
    plannedDutyHours: { type: Number, required: true, min: 0 },
    maxAllowedDutyHours: { type: Number, default: 10 },
    restHoursBeforeDuty: { type: Number, required: true, min: 0 },
    minRequiredRestHours: { type: Number, default: 12 },
    medicalValidUntil: { type: Date, required: true },
    licenceValidUntil: { type: Date, required: true },
    approved: { type: Boolean, required: true },
    violations: { type: [String], default: [] },
    checkedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const RosterAssignmentCheck = mongoose.model<IRosterAssignmentCheck>(
  'RosterAssignmentCheck',
  RosterAssignmentCheckSchema
);
