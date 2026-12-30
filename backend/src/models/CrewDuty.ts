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

export interface ICrewMember extends Document {
  employeeCode: string;
  fullName: string;
  role: 'CAPTAIN' | 'FIRST_OFFICER' | 'CABIN_CREW';
  baseAirportIata: string;
  ratedModels: string[];
  active: boolean;
  medicalValidUntil: Date;
  licenceValidUntil: Date;
}

const CrewMemberSchema = new Schema<ICrewMember>(
  {
    employeeCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    fullName: { type: String, required: true },
    role: { type: String, enum: ['CAPTAIN', 'FIRST_OFFICER', 'CABIN_CREW'], required: true, index: true },
    baseAirportIata: { type: String, required: true, uppercase: true, trim: true, index: true },
    ratedModels: { type: [String], default: [] },
    active: { type: Boolean, default: true },
    medicalValidUntil: { type: Date, required: true },
    licenceValidUntil: { type: Date, required: true },
  },
  { timestamps: true }
);

export const CrewMember = mongoose.model<ICrewMember>('CrewMember', CrewMemberSchema);

export interface ITrainingPlan extends Document {
  planCode: string;
  aircraftModel: string;
  baseAirportIata: string;
  rolesNeeded: string[];
  estimatedDays: number;
  earliestReadyDate: Date;
  triggerWorkflowRunId?: string;
  status: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED';
  reason: string;
}

const TrainingPlanSchema = new Schema<ITrainingPlan>(
  {
    planCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    aircraftModel: { type: String, required: true },
    baseAirportIata: { type: String, required: true, uppercase: true, trim: true },
    rolesNeeded: { type: [String], default: [] },
    estimatedDays: { type: Number, default: 20, min: 1 },
    earliestReadyDate: { type: Date, required: true },
    triggerWorkflowRunId: { type: String },
    status: { type: String, enum: ['PLANNED', 'IN_PROGRESS', 'COMPLETED'], default: 'PLANNED' },
    reason: { type: String, required: true },
  },
  { timestamps: true }
);

export const TrainingPlan = mongoose.model<ITrainingPlan>('TrainingPlan', TrainingPlanSchema);

export interface IHiringJob extends Document {
  jobCode: string;
  aircraftModel: string;
  baseAirportIata: string;
  role: 'CAPTAIN' | 'FIRST_OFFICER' | 'CABIN_CREW';
  headcountNeeded: number;
  triggerWorkflowRunId?: string;
  status: 'OPEN' | 'FILLED' | 'CANCELLED';
  reason: string;
}

const HiringJobSchema = new Schema<IHiringJob>(
  {
    jobCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    aircraftModel: { type: String, required: true },
    baseAirportIata: { type: String, required: true, uppercase: true, trim: true },
    role: { type: String, enum: ['CAPTAIN', 'FIRST_OFFICER', 'CABIN_CREW'], required: true },
    headcountNeeded: { type: Number, required: true, min: 1 },
    triggerWorkflowRunId: { type: String },
    status: { type: String, enum: ['OPEN', 'FILLED', 'CANCELLED'], default: 'OPEN' },
    reason: { type: String, required: true },
  },
  { timestamps: true }
);

export const HiringJob = mongoose.model<IHiringJob>('HiringJob', HiringJobSchema);
