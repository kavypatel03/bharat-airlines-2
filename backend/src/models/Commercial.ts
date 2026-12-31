import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export interface IFareBucket {
  code: string;
  cabin: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS';
  fareINR: number;
  seatsAllocated: number;
}

export interface IFlightSchedule extends Document {
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  departureUtc: Date;
  arrivalUtc: Date;
  aircraftRegistration: string;
  aircraftModel: string;
  seatsTotal: number;
  seatsAvailable: number;
  baseFareINR: number;
  gstRatePct: number;
  status:
    | 'SCHEDULED'
    | 'CHECK_IN'
    | 'BOARDING'
    | 'DEPARTED'
    | 'AIRBORNE'
    | 'APPROACH'
    | 'LANDED'
    | 'TURNAROUND'
    | 'ARRIVED'
    | 'DELAYED'
    | 'CANCELLED';
  delayMinutes?: number;
  delayReason?: string;
  delayedByFlightNumber?: string;
  estimatedDepartureUtc?: Date;
  estimatedArrivalUtc?: Date;
  waitingForCrew?: boolean;
  slotChecked?: boolean;
  workflowRunId?: string;
  fareBuckets?: IFareBucket[];
  dataLabel: DataLabel;
}

const FareBucketSchema = new Schema<IFareBucket>(
  {
    code: { type: String, required: true },
    cabin: { type: String, enum: ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS'], required: true },
    fareINR: { type: Number, required: true, min: 0 },
    seatsAllocated: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const FlightScheduleSchema = new Schema<IFlightSchedule>(
  {
    flightNumber: { type: String, required: true, uppercase: true, trim: true, index: true },
    originIata: { type: String, required: true, uppercase: true, trim: true, index: true },
    destinationIata: { type: String, required: true, uppercase: true, trim: true, index: true },
    departureUtc: { type: Date, required: true, index: true },
    arrivalUtc: { type: Date, required: true },
    aircraftRegistration: { type: String, required: true, uppercase: true, trim: true },
    aircraftModel: { type: String, required: true },
    seatsTotal: { type: Number, required: true, min: 1 },
    seatsAvailable: { type: Number, required: true, min: 0 },
    baseFareINR: { type: Number, required: true, min: 0 },
    gstRatePct: { type: Number, default: 5, min: 0, max: 28 },
    status: {
      type: String,
      enum: [
        'SCHEDULED',
        'CHECK_IN',
        'BOARDING',
        'DEPARTED',
        'AIRBORNE',
        'APPROACH',
        'LANDED',
        'TURNAROUND',
        'ARRIVED',
        'DELAYED',
        'CANCELLED',
      ],
      default: 'SCHEDULED',
    },
    delayMinutes: { type: Number, default: 0, min: 0 },
    delayReason: { type: String },
    delayedByFlightNumber: { type: String },
    estimatedDepartureUtc: { type: Date },
    estimatedArrivalUtc: { type: Date },
    waitingForCrew: { type: Boolean, default: false },
    slotChecked: { type: Boolean, default: false },
    workflowRunId: { type: String, index: true },
    fareBuckets: { type: [FareBucketSchema], default: [] },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'SIMULATED' },
  },
  { timestamps: true }
);

export const FlightSchedule = mongoose.model<IFlightSchedule>('FlightSchedule', FlightScheduleSchema);

export interface IBookingOrder extends Document {
  pnr: string;
  flightScheduleId: mongoose.Types.ObjectId;
  flightScheduleIds?: mongoose.Types.ObjectId[];
  segments?: Array<{
    flightScheduleId: mongoose.Types.ObjectId;
    flightNumber: string;
    originIata: string;
    destinationIata: string;
    departureUtc: Date;
    arrivalUtc: Date;
  }>;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  customerUserId?: mongoose.Types.ObjectId;
  customerEmail: string;
  passengers: Array<{
    fullName: string;
    dateOfBirth?: Date;
    specialAssistance?: string[];
    seatNumber?: string;
  }>;
  seatCount: number;
  cabinClass?: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS';
  baseFareINR: number;
  taxINR: number;
  totalINR: number;
  paymentStatus: 'PENDING' | 'CAPTURED' | 'FAILED' | 'REFUND_PENDING' | 'REFUNDED';
  ticketStatus: 'UNISSUED' | 'ISSUED' | 'FLOWN' | 'CANCELLED';
  hotelBackupDisclosed?: boolean;
  hotelBackupName?: string;
  paymentLedgerEntryNumber?: number;
  flownLedgerEntryNumber?: number;
  cancelLedgerEntryNumber?: number;
  refundAmountINR?: number;
  dataLabel: DataLabel;
}

const BookingOrderSchema = new Schema<IBookingOrder>(
  {
    pnr: { type: String, required: true, unique: true, uppercase: true, trim: true },
    flightScheduleId: { type: Schema.Types.ObjectId, ref: 'FlightSchedule', required: true, index: true },
    flightScheduleIds: [{ type: Schema.Types.ObjectId, ref: 'FlightSchedule' }],
    segments: [
      {
        flightScheduleId: { type: Schema.Types.ObjectId, ref: 'FlightSchedule', required: true },
        flightNumber: { type: String, required: true },
        originIata: { type: String, required: true },
        destinationIata: { type: String, required: true },
        departureUtc: { type: Date, required: true },
        arrivalUtc: { type: Date, required: true },
      },
    ],
    flightNumber: { type: String, required: true },
    originIata: { type: String, required: true },
    destinationIata: { type: String, required: true },
    customerUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    customerEmail: { type: String, required: true, lowercase: true, trim: true },
    passengers: [
      {
        fullName: { type: String, required: true },
        dateOfBirth: Date,
        specialAssistance: { type: [String], default: [] },
        seatNumber: { type: String, trim: true, uppercase: true },
      },
    ],
    seatCount: { type: Number, required: true, min: 1 },
    cabinClass: { type: String, enum: ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS'], default: 'ECONOMY' },
    baseFareINR: { type: Number, required: true, min: 0 },
    taxINR: { type: Number, required: true, min: 0 },
    totalINR: { type: Number, required: true, min: 0 },
    paymentStatus: {
      type: String,
      enum: ['PENDING', 'CAPTURED', 'FAILED', 'REFUND_PENDING', 'REFUNDED'],
      default: 'PENDING',
    },
    ticketStatus: {
      type: String,
      enum: ['UNISSUED', 'ISSUED', 'FLOWN', 'CANCELLED'],
      default: 'UNISSUED',
    },
    hotelBackupDisclosed: { type: Boolean, default: false },
    hotelBackupName: { type: String },
    paymentLedgerEntryNumber: Number,
    flownLedgerEntryNumber: Number,
    cancelLedgerEntryNumber: Number,
    refundAmountINR: Number,
    dataLabel: { type: String, enum: DATA_LABELS, default: 'SIMULATED' },
  },
  { timestamps: true }
);

export const BookingOrder = mongoose.model<IBookingOrder>('BookingOrder', BookingOrderSchema);

export interface IServiceRecoveryCase extends Document {
  caseCode: string;
  pnr?: string;
  caseType: 'SPECIAL_ASSISTANCE' | 'COMPLAINT' | 'LOST_BAGGAGE' | 'SERVICE_RECOVERY';
  category: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  description: string;
  ownerRole: string;
  responseDeadline: Date;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  resolutionNote?: string;
  compensationCreditINR: number;
  dataLabel: DataLabel;
}

const ServiceRecoveryCaseSchema = new Schema<IServiceRecoveryCase>(
  {
    caseCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    pnr: { type: String, uppercase: true, trim: true },
    caseType: {
      type: String,
      enum: ['SPECIAL_ASSISTANCE', 'COMPLAINT', 'LOST_BAGGAGE', 'SERVICE_RECOVERY'],
      required: true,
    },
    category: { type: String, required: true },
    severity: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], default: 'MEDIUM' },
    description: { type: String, required: true },
    ownerRole: { type: String, default: 'STATION_MANAGER' },
    responseDeadline: { type: Date, required: true },
    status: { type: String, enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED'], default: 'OPEN' },
    resolutionNote: String,
    compensationCreditINR: { type: Number, default: 0, min: 0 },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'MANUAL' },
  },
  { timestamps: true }
);

export const ServiceRecoveryCase = mongoose.model<IServiceRecoveryCase>(
  'ServiceRecoveryCase',
  ServiceRecoveryCaseSchema
);
