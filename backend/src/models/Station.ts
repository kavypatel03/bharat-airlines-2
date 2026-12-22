import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export interface IAirportSlot {
  slotId: string;
  season: string; // e.g. W26, S27
  movementType: 'ARRIVAL' | 'DEPARTURE';
  timeUtc: string; // HH:MM
  daysOfWeek: number[]; // 1-7
  status: 'REQUESTED' | 'APPROVED' | 'DENIED' | 'SUSPENDED';
  evidenceRef?: string;
  conditions?: string;
  lastVerifiedDate?: Date;
}

export interface IStationCharge {
  chargeType: 'LANDING' | 'PARKING' | 'PASSENGER_SERVICE' | 'SECURITY' | 'NAVIGATION' | 'TERMINAL' | 'BRIDGE' | 'LIGHTING' | 'OTHER';
  amount: number;
  currency: string;
  effectiveFrom: Date;
  effectiveTo?: Date;
  unit: string;
  dataLabel: DataLabel;
}

export interface IStation extends Document {
  iata: string;
  icao: string;
  airportName: string;
  city: string;
  country: string;
  isHub: boolean;
  operatingHoursUtc: string;
  curfewStartUtc?: string;
  curfewEndUtc?: string;
  maxRunwayLengthM: number;
  terminals: string[];
  totalGates: number;
  contactStands: number;
  remoteStands: number;
  maxTurnaroundsPerHour: number;
  facilities: {
    checkInDesks: number;
    kiosks: number;
    boardingGates: number;
    baggageBelts: number;
    transferDesks: number;
    lounges: number;
    disruptionDeskAvailable: boolean;
  };
  groundHandlingContract?: {
    vendorName: string;
    slaTurnaroundMins: number;
    staffingHeadcount: number;
    delayPenaltyPerMinINR: number;
    serviceQualityScore: number;
    contractExpiryDate?: Date;
  };
  contacts: {
    stationManagerName: string;
    dutyPhone: string;
    emergencyPhone: string;
    escalationEmail: string;
  };
  slots: IAirportSlot[];
  charges: IStationCharge[];
  openingChecklist: Array<{
    key: string;
    label: string;
    completed: boolean;
    verifiedAt?: Date;
  }>;
  dataLabel: DataLabel;
}

const StationSchema = new Schema<IStation>(
  {
    iata: { type: String, required: true, unique: true, uppercase: true, trim: true },
    icao: { type: String, required: true, uppercase: true, trim: true },
    airportName: { type: String, required: true },
    city: { type: String, required: true },
    country: { type: String, required: true },
    isHub: { type: Boolean, default: false },
    operatingHoursUtc: { type: String, default: '00:00-23:59' },
    curfewStartUtc: { type: String },
    curfewEndUtc: { type: String },
    maxRunwayLengthM: { type: Number, required: true },
    terminals: { type: [String], default: ['T1'] },
    totalGates: { type: Number, default: 4, min: 0 },
    contactStands: { type: Number, default: 2, min: 0 },
    remoteStands: { type: Number, default: 2, min: 0 },
    maxTurnaroundsPerHour: { type: Number, default: 2, min: 1 },
    facilities: {
      checkInDesks: { type: Number, default: 6 },
      kiosks: { type: Number, default: 4 },
      boardingGates: { type: Number, default: 2 },
      baggageBelts: { type: Number, default: 2 },
      transferDesks: { type: Number, default: 1 },
      lounges: { type: Number, default: 0 },
      disruptionDeskAvailable: { type: Boolean, default: false },
    },
    groundHandlingContract: {
      vendorName: String,
      slaTurnaroundMins: Number,
      staffingHeadcount: Number,
      delayPenaltyPerMinINR: Number,
      serviceQualityScore: Number,
      contractExpiryDate: Date,
    },
    contacts: {
      stationManagerName: { type: String, required: true },
      dutyPhone: { type: String, required: true },
      emergencyPhone: { type: String, required: true },
      escalationEmail: { type: String, required: true },
    },
    slots: [
      {
        slotId: { type: String, required: true },
        season: { type: String, required: true },
        movementType: { type: String, enum: ['ARRIVAL', 'DEPARTURE'], required: true },
        timeUtc: { type: String, required: true },
        daysOfWeek: { type: [Number], default: [1, 2, 3, 4, 5, 6, 7] },
        status: { type: String, enum: ['REQUESTED', 'APPROVED', 'DENIED', 'SUSPENDED'], default: 'REQUESTED' },
        evidenceRef: String,
        conditions: String,
        lastVerifiedDate: Date,
      },
    ],
    charges: [
      {
        chargeType: {
          type: String,
          enum: ['LANDING', 'PARKING', 'PASSENGER_SERVICE', 'SECURITY', 'NAVIGATION', 'TERMINAL', 'BRIDGE', 'LIGHTING', 'OTHER'],
          required: true,
        },
        amount: { type: Number, required: true, min: 0 },
        currency: { type: String, default: 'INR' },
        effectiveFrom: { type: Date, required: true },
        effectiveTo: Date,
        unit: { type: String, default: 'per turnaround' },
        dataLabel: { type: String, enum: DATA_LABELS, default: 'ESTIMATED' },
      },
    ],
    openingChecklist: [
      {
        key: { type: String, required: true },
        label: { type: String, required: true },
        completed: { type: Boolean, default: false },
        verifiedAt: Date,
      },
    ],
    dataLabel: { type: String, enum: DATA_LABELS, default: 'SIMULATED' },
  },
  { timestamps: true }
);

export const Station = mongoose.model<IStation>('Station', StationSchema);
