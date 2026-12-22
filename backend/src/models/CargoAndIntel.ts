import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

// 3.6 Cargo, Mail & Belly-Hold
export interface ICargoBooking extends Document {
  awbNumber: string;
  flightNumber: string;
  routeCode: string;
  shipperName: string;
  consigneeName: string;
  category: 'GENERAL' | 'EXPRESS' | 'MAIL' | 'PERISHABLE' | 'PHARMA' | 'VALUABLE' | 'DANGEROUS_GOODS';
  commodityDescription: string;
  actualWeightKg: number;
  volumeCbm: number;
  chargeableWeightKg: number;
  revenueINR: number;
  availableBellyCapacityKg: number;
  dgDeclarationOnFile: boolean;
  trainedStaffReviewerName?: string;
  stationSupportsCategory: boolean;
  accepted: boolean;
  rejectionReasons: string[];
  dataLabel: DataLabel;
}

const CargoBookingSchema = new Schema<ICargoBooking>(
  {
    awbNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    flightNumber: { type: String, required: true, uppercase: true, trim: true },
    routeCode: { type: String, required: true, uppercase: true, trim: true },
    shipperName: { type: String, required: true },
    consigneeName: { type: String, required: true },
    category: {
      type: String,
      enum: ['GENERAL', 'EXPRESS', 'MAIL', 'PERISHABLE', 'PHARMA', 'VALUABLE', 'DANGEROUS_GOODS'],
      required: true,
    },
    commodityDescription: { type: String, required: true },
    actualWeightKg: { type: Number, required: true, min: 0.1 },
    volumeCbm: { type: Number, required: true, min: 0.01 },
    chargeableWeightKg: { type: Number, required: true, min: 0.1 },
    revenueINR: { type: Number, required: true, min: 0 },
    availableBellyCapacityKg: { type: Number, required: true, min: 0 },
    dgDeclarationOnFile: { type: Boolean, default: false },
    trainedStaffReviewerName: String,
    stationSupportsCategory: { type: Boolean, default: true },
    accepted: { type: Boolean, required: true },
    rejectionReasons: { type: [String], default: [] },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'SIMULATED' },
  },
  { timestamps: true }
);

export const CargoBooking = mongoose.model<ICargoBooking>('CargoBooking', CargoBookingSchema);

// 3.14 Competitor Intelligence & Benchmarking
export interface ICompetitorBenchmark extends Document {
  carrierCode: string;
  carrierName: string;
  segment: 'GLOBAL_HUB' | 'SERVICE_LEADER' | 'REGIONAL_HUB' | 'INDIAN_CARRIER';
  publiclyDocumentedStrength: string;
  sourceRef: string;
  observationDate: Date;
  metrics: {
    priceScore?: number; // 0-100 or undefined -> "Not available"
    journeyTimeScore?: number;
    connectionQualityScore?: number;
    scheduleConvenienceScore?: number;
    baggageScore?: number;
    seatProductScore?: number;
    loyaltyScore?: number;
    serviceScore?: number;
  };
  dataLabel: DataLabel;
}

const CompetitorBenchmarkSchema = new Schema<ICompetitorBenchmark>(
  {
    carrierCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    carrierName: { type: String, required: true },
    segment: { type: String, enum: ['GLOBAL_HUB', 'SERVICE_LEADER', 'REGIONAL_HUB', 'INDIAN_CARRIER'], required: true },
    publiclyDocumentedStrength: { type: String, required: true },
    sourceRef: { type: String, required: true },
    observationDate: { type: Date, default: Date.now },
    metrics: {
      priceScore: Number,
      journeyTimeScore: Number,
      connectionQualityScore: Number,
      scheduleConvenienceScore: Number,
      baggageScore: Number,
      seatProductScore: Number,
      loyaltyScore: Number,
      serviceScore: Number,
    },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'ESTIMATED' },
  },
  { timestamps: true }
);

export const CompetitorBenchmark = mongoose.model<ICompetitorBenchmark>('CompetitorBenchmark', CompetitorBenchmarkSchema);

// 3.11 Sustainability, Fuel Efficiency & Emissions
export interface IEmissionsRecord extends Document {
  flightNumber: string;
  routeCode: string;
  fuelBurnKg: number;
  co2FactorKgPerKgFuel: number;
  totalCo2Kg: number;
  passengerSharePct: number;
  cargoSharePct: number;
  passengerCo2Kg: number;
  cargoCo2Kg: number;
  safClaimedPct: number;
  safEvidenceRef?: string;
  offsetPurchasedKg: number; // Recorded SEPARATELY from actual emissions reductions
  methodologyNote: string;
  dataLabel: DataLabel;
}

const EmissionsRecordSchema = new Schema<IEmissionsRecord>(
  {
    flightNumber: { type: String, required: true, uppercase: true, trim: true },
    routeCode: { type: String, required: true, uppercase: true, trim: true },
    fuelBurnKg: { type: Number, required: true, min: 0 },
    co2FactorKgPerKgFuel: { type: Number, default: 3.16 },
    totalCo2Kg: { type: Number, required: true, min: 0 },
    passengerSharePct: { type: Number, min: 0, max: 100, default: 85 },
    cargoSharePct: { type: Number, min: 0, max: 100, default: 15 },
    passengerCo2Kg: { type: Number, required: true, min: 0 },
    cargoCo2Kg: { type: Number, required: true, min: 0 },
    safClaimedPct: { type: Number, min: 0, max: 100, default: 0 },
    safEvidenceRef: String,
    offsetPurchasedKg: { type: Number, min: 0, default: 0 },
    methodologyNote: { type: String, required: true },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'ESTIMATED' },
  },
  { timestamps: true }
);

export const EmissionsRecord = mongoose.model<IEmissionsRecord>('EmissionsRecord', EmissionsRecordSchema);

// 3.15 AI Governance & Model Testing
export interface IAiAgentGovernance extends Document {
  agentId: string;
  name: string;
  businessOwner: string;
  technicalOwner: string;
  purpose: string;
  modelVersion: string;
  humanApprovalLimitINR: number;
  prohibitedActions: string[];
  knownLimitations: string;
  rollbackPlan: string;
  biasCheckStatus: 'PASSED' | 'NEEDS_REVIEW' | 'NOT_RUN';
  dataLabel: DataLabel;
}

const AiAgentGovernanceSchema = new Schema<IAiAgentGovernance>(
  {
    agentId: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true },
    businessOwner: { type: String, required: true },
    technicalOwner: { type: String, required: true },
    purpose: { type: String, required: true },
    modelVersion: { type: String, required: true },
    humanApprovalLimitINR: { type: Number, default: 0, min: 0 },
    prohibitedActions: { type: [String], default: [] },
    knownLimitations: { type: String, required: true },
    rollbackPlan: { type: String, required: true },
    biasCheckStatus: { type: String, enum: ['PASSED', 'NEEDS_REVIEW', 'NOT_RUN'], default: 'NOT_RUN' },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'MANUAL' },
  },
  { timestamps: true }
);

export const AiAgentGovernance = mongoose.model<IAiAgentGovernance>('AiAgentGovernance', AiAgentGovernanceSchema);
