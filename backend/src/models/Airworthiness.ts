import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export interface IDefectItem {
  defectCode: string;
  logType: 'TECH_LOG' | 'CABIN_LOG';
  description: string;
  severity: 'NO_GO' | 'MEL_DEFERRED' | 'CDL_DEFERRED' | 'MINOR_INFO';
  melCdlReference?: string; // Only from operator-approved documents
  expiryDate?: Date;
  operatingLimits?: string;
  requiredPartSku?: string;
  resolved: boolean;
  reportedAt: Date;
  resolvedAt?: Date;
}

export interface IReleaseRecord {
  releaseId: string;
  engineerName: string;
  licenceNumber: string;
  inspectionType: 'DAILY' | 'WEEKLY' | 'A_CHECK' | 'C_CHECK' | 'D_CHECK' | 'DEFECT_RECTIFICATION';
  validUntil: Date;
  signedAt: Date;
  independentInspectionBy?: string;
}

export interface IAircraftTail extends Document {
  registration: string;
  modelCode: string;
  ownership: 'LEASED' | 'PURCHASED';
  operationalStatus: 'IN_PREPARATION' | 'READY' | 'GROUNDED' | 'RETIRED';
  baseAirportIata: string;
  monthlyLeaseINR: number;
  purchasePriceINR: number;
  totalFlightHours: number;
  totalCycles: number;
  ageYears: number;
  nextInspectionDueAt: Date;
  maintenanceReserveINR: number;
  engineHealthEstimate: {
    oilConsumptionStatus: 'NORMAL' | 'WATCH' | 'ACTION_REQUIRED';
    vibrationTrend: 'STABLE' | 'RISING';
    estimatedNextShopVisitHours: number;
    dataLabel: DataLabel;
  };
  defects: IDefectItem[];
  releaseRecords: IReleaseRecord[];
  lifeLimitedParts: Array<{
    partName: string;
    serialNumber: string;
    cyclesUsed: number;
    cyclesLimit: number;
  }>;
  dataLabel: DataLabel;
}

const AircraftTailSchema = new Schema<IAircraftTail>(
  {
    registration: { type: String, required: true, unique: true, uppercase: true, trim: true },
    modelCode: { type: String, required: true },
    ownership: { type: String, enum: ['LEASED', 'PURCHASED'], default: 'LEASED' },
    operationalStatus: { type: String, enum: ['IN_PREPARATION', 'READY', 'GROUNDED', 'RETIRED'], default: 'READY' },
    baseAirportIata: { type: String, uppercase: true, trim: true, default: 'DEL' },
    monthlyLeaseINR: { type: Number, default: 0, min: 0 },
    purchasePriceINR: { type: Number, default: 0, min: 0 },
    totalFlightHours: { type: Number, default: 0, min: 0 },
    totalCycles: { type: Number, default: 0, min: 0 },
    ageYears: { type: Number, default: 0, min: 0 },
    nextInspectionDueAt: { type: Date, required: true },
    maintenanceReserveINR: { type: Number, default: 0, min: 0 },
    engineHealthEstimate: {
      oilConsumptionStatus: { type: String, enum: ['NORMAL', 'WATCH', 'ACTION_REQUIRED'], default: 'NORMAL' },
      vibrationTrend: { type: String, enum: ['STABLE', 'RISING'], default: 'STABLE' },
      estimatedNextShopVisitHours: { type: Number, default: 18000 },
      dataLabel: { type: String, enum: DATA_LABELS, default: 'SIMULATED' },
    },
    defects: [
      {
        defectCode: { type: String, required: true },
        logType: { type: String, enum: ['TECH_LOG', 'CABIN_LOG'], required: true },
        description: { type: String, required: true },
        severity: { type: String, enum: ['NO_GO', 'MEL_DEFERRED', 'CDL_DEFERRED', 'MINOR_INFO'], required: true },
        melCdlReference: String,
        expiryDate: Date,
        operatingLimits: String,
        requiredPartSku: String,
        resolved: { type: Boolean, default: false },
        reportedAt: { type: Date, default: Date.now },
        resolvedAt: Date,
      },
    ],
    releaseRecords: [
      {
        releaseId: { type: String, required: true },
        engineerName: { type: String, required: true },
        licenceNumber: { type: String, required: true },
        inspectionType: {
          type: String,
          enum: ['DAILY', 'WEEKLY', 'A_CHECK', 'C_CHECK', 'D_CHECK', 'DEFECT_RECTIFICATION'],
          required: true,
        },
        validUntil: { type: Date, required: true },
        signedAt: { type: Date, default: Date.now },
        independentInspectionBy: String,
      },
    ],
    lifeLimitedParts: [
      {
        partName: { type: String, required: true },
        serialNumber: { type: String, required: true },
        cyclesUsed: { type: Number, required: true },
        cyclesLimit: { type: Number, required: true },
      },
    ],
    dataLabel: { type: String, enum: DATA_LABELS, default: 'SIMULATED' },
  },
  { timestamps: true }
);

export const AircraftTail = mongoose.model<IAircraftTail>('AircraftTail', AircraftTailSchema);
