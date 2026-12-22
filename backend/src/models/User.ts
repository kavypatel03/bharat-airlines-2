import mongoose, { Schema, type Document } from 'mongoose';

export const USER_ROLES = [
  'MD',
  'FINANCE',
  'SAFETY',
  'ENGINEER',
  'PILOT',
  'STATION_MANAGER',
  'SUPPLIER',
  'CORPORATE',
  'CUSTOMER',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export interface IUser extends Document {
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  active: boolean;
  mfaEnabled: boolean;
  sessionVersion: number;
  licenceNumber?: string;
  stationIata?: string;
  companyName?: string;
  gstNumber?: string;
  consentMarketing: boolean;
  consentPartnerSharing: boolean;
  consentUpdatedAt?: Date;
  lastLoginAt?: Date;
  failedLoginAttempts: number;
  lockedUntil?: Date;
}

const UserSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    fullName: { type: String, required: true, trim: true },
    role: { type: String, enum: USER_ROLES, required: true, index: true },
    active: { type: Boolean, default: true },
    mfaEnabled: { type: Boolean, default: false },
    sessionVersion: { type: Number, default: 1 },
    licenceNumber: { type: String, trim: true },
    stationIata: { type: String, uppercase: true, trim: true },
    companyName: { type: String, trim: true },
    gstNumber: { type: String, uppercase: true, trim: true },
    consentMarketing: { type: Boolean, default: false },
    consentPartnerSharing: { type: Boolean, default: false },
    consentUpdatedAt: { type: Date },
    lastLoginAt: { type: Date },
    failedLoginAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date },
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>('User', UserSchema);
