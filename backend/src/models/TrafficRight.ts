import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export interface IVisaTransitRule {
  passengerNationality: string;
  transitRequired: boolean;
  entryVisaRequired: boolean;
  notes: string;
  sourceRef: string;
  lastCheckedDate: Date;
}

export interface ITrafficRight extends Document {
  routeCode: string; // e.g. DEL-DXB
  originIata: string;
  destinationIata: string;
  countryPair: string; // e.g. IN-AE
  isInternational: boolean;
  bilateralAgreementRef: string;
  approvalAuthority: string;
  trafficRightsScope: string; // e.g. 3rd/4th freedom
  permittedPoints: string[];
  weeklyFrequencyLimit: number;
  aircraftRestrictions: string[];
  seasonalRestrictions?: string;
  applicationDate?: Date;
  status: 'NOT_VERIFIED' | 'APPLIED' | 'APPROVED' | 'DENIED' | 'EXPIRED';
  evidenceRef?: string;
  originSlotApproved: boolean;
  destinationSlotApproved: boolean;
  overflightPermitsApproved: boolean;
  landingPermitApproved: boolean;
  codeShareAllowed: boolean;
  interlineAllowed: boolean;
  wetLeaseAllowed: boolean;
  charterAllowed: boolean;
  expiryDate?: Date;
  visaRules: IVisaTransitRule[];
  dataLabel: DataLabel;
}

const TrafficRightSchema = new Schema<ITrafficRight>(
  {
    routeCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    originIata: { type: String, required: true, uppercase: true, trim: true },
    destinationIata: { type: String, required: true, uppercase: true, trim: true },
    countryPair: { type: String, required: true, uppercase: true, trim: true },
    isInternational: { type: Boolean, default: true },
    bilateralAgreementRef: { type: String, default: 'Not verified' },
    approvalAuthority: { type: String, default: 'DGCA / MoCA / Foreign CAA' },
    trafficRightsScope: { type: String, default: 'Not verified' },
    permittedPoints: { type: [String], default: [] },
    weeklyFrequencyLimit: { type: Number, default: 0, min: 0 },
    aircraftRestrictions: { type: [String], default: [] },
    seasonalRestrictions: { type: String },
    applicationDate: { type: Date },
    status: {
      type: String,
      enum: ['NOT_VERIFIED', 'APPLIED', 'APPROVED', 'DENIED', 'EXPIRED'],
      default: 'NOT_VERIFIED',
      index: true,
    },
    evidenceRef: { type: String },
    originSlotApproved: { type: Boolean, default: false },
    destinationSlotApproved: { type: Boolean, default: false },
    overflightPermitsApproved: { type: Boolean, default: false },
    landingPermitApproved: { type: Boolean, default: false },
    codeShareAllowed: { type: Boolean, default: false },
    interlineAllowed: { type: Boolean, default: false },
    wetLeaseAllowed: { type: Boolean, default: false },
    charterAllowed: { type: Boolean, default: false },
    expiryDate: { type: Date },
    visaRules: [
      {
        passengerNationality: { type: String, required: true },
        transitRequired: { type: Boolean, default: false },
        entryVisaRequired: { type: Boolean, default: true },
        notes: { type: String, default: '' },
        sourceRef: { type: String, required: true },
        lastCheckedDate: { type: Date, required: true },
      },
    ],
    dataLabel: { type: String, enum: DATA_LABELS, default: 'UNVERIFIED' },
  },
  { timestamps: true }
);

export const TrafficRight = mongoose.model<ITrafficRight>('TrafficRight', TrafficRightSchema);
