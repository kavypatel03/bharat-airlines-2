import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export interface IDisruptionOption {
  optionId: string;
  label: string;
  actionType: 'SWAP_AIRCRAFT' | 'REVISED_DEPARTURE' | 'REBOOK_OWN' | 'REBOOK_PARTNER' | 'REFUND' | 'HOTEL_AND_MEAL';
  estimatedCostINR: number;
  customerImpactScore: number; // 1 (low impact) to 10 (severe)
  legalDutyMet: boolean;
  operationalRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  requiresMdApproval: boolean;
}

export interface IDisruptionCase extends Document {
  caseCode: string;
  flightNumber: string;
  eventType: 'DELAY' | 'CANCELLATION' | 'DIVERSION' | 'MISSED_CONNECTION' | 'AIRPORT_CLOSURE' | 'AIRCRAFT_CHANGE';
  detectionSource: string;
  confidencePct: number;
  affectedPassengers: number;
  missedConnections: number;
  crewLegalityImpact: boolean;
  estimatedTotalCostINR: number;
  options: IDisruptionOption[];
  selectedOptionId?: string;
  status: 'DETECTED' | 'OPTIONS_READY' | 'PENDING_MD_APPROVAL' | 'APPROVED' | 'NOTIFIED' | 'RECONCILED';
  passengerCommunications: Array<{
    channel: 'EMAIL' | 'SMS' | 'PUSH' | 'AIRPORT_DESK';
    message: string;
    sentAt: Date;
  }>;
  reconciledCostINR?: number;
  recoveryScore?: number; // 0-100
  dataLabel: DataLabel;
}

const DisruptionCaseSchema = new Schema<IDisruptionCase>(
  {
    caseCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    flightNumber: { type: String, required: true, uppercase: true, trim: true },
    eventType: {
      type: String,
      enum: ['DELAY', 'CANCELLATION', 'DIVERSION', 'MISSED_CONNECTION', 'AIRPORT_CLOSURE', 'AIRCRAFT_CHANGE'],
      required: true,
    },
    detectionSource: { type: String, required: true },
    confidencePct: { type: Number, min: 0, max: 100, default: 80 },
    affectedPassengers: { type: Number, default: 0, min: 0 },
    missedConnections: { type: Number, default: 0, min: 0 },
    crewLegalityImpact: { type: Boolean, default: false },
    estimatedTotalCostINR: { type: Number, default: 0, min: 0 },
    options: [
      {
        optionId: { type: String, required: true },
        label: { type: String, required: true },
        actionType: {
          type: String,
          enum: ['SWAP_AIRCRAFT', 'REVISED_DEPARTURE', 'REBOOK_OWN', 'REBOOK_PARTNER', 'REFUND', 'HOTEL_AND_MEAL'],
          required: true,
        },
        estimatedCostINR: { type: Number, required: true, min: 0 },
        customerImpactScore: { type: Number, min: 1, max: 10, required: true },
        legalDutyMet: { type: Boolean, required: true },
        operationalRisk: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH'], default: 'MEDIUM' },
        requiresMdApproval: { type: Boolean, default: false },
      },
    ],
    selectedOptionId: String,
    status: {
      type: String,
      enum: ['DETECTED', 'OPTIONS_READY', 'PENDING_MD_APPROVAL', 'APPROVED', 'NOTIFIED', 'RECONCILED'],
      default: 'DETECTED',
    },
    passengerCommunications: [
      {
        channel: { type: String, enum: ['EMAIL', 'SMS', 'PUSH', 'AIRPORT_DESK'] },
        message: String,
        sentAt: { type: Date, default: Date.now },
      },
    ],
    reconciledCostINR: Number,
    recoveryScore: { type: Number, min: 0, max: 100 },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'SIMULATED' },
  },
  { timestamps: true }
);

export const DisruptionCase = mongoose.model<IDisruptionCase>('DisruptionCase', DisruptionCaseSchema);
