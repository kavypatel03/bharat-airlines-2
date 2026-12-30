import mongoose, { Schema, type Document } from 'mongoose';

export interface IHotelContract extends Document {
  contractCode: string;
  cityIata: string;
  hotelName: string;
  roomLimit: number;
  roomsBooked: number;
  pricePerNightINR: number;
  releaseHoursBefore: number;
  cancellationPenaltyINR: number;
  rating: number;
  backupHotelName: string;
  publicSitePriceINR?: number;
  publicPriceCheckedDate?: Date;
  active: boolean;
}

const HotelContractSchema = new Schema<IHotelContract>(
  {
    contractCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    cityIata: { type: String, required: true, uppercase: true, trim: true, index: true },
    hotelName: { type: String, required: true },
    roomLimit: { type: Number, required: true, min: 1 },
    roomsBooked: { type: Number, default: 0, min: 0 },
    pricePerNightINR: { type: Number, required: true, min: 0 },
    releaseHoursBefore: { type: Number, default: 24 },
    cancellationPenaltyINR: { type: Number, default: 0 },
    rating: { type: Number, default: 4.3, min: 1, max: 5 },
    backupHotelName: { type: String, required: true },
    publicSitePriceINR: Number,
    publicPriceCheckedDate: Date,
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const HotelContract = mongoose.model<IHotelContract>('HotelContract', HotelContractSchema);

export interface IBusTrip extends Document {
  tripCode: string;
  cityIata: string;
  routeLabel: string;
  capacity: number;
  bookedSeats: number;
  basePricePerSeatINR: number;
  minPricePerSeatINR: number;
  active: boolean;
}

const BusTripSchema = new Schema<IBusTrip>(
  {
    tripCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    cityIata: { type: String, required: true, uppercase: true, trim: true, index: true },
    routeLabel: { type: String, required: true },
    capacity: { type: Number, required: true, min: 1 },
    bookedSeats: { type: Number, default: 0, min: 0 },
    basePricePerSeatINR: { type: Number, required: true, min: 0 },
    minPricePerSeatINR: { type: Number, required: true, min: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const BusTrip = mongoose.model<IBusTrip>('BusTrip', BusTripSchema);

export interface ITaxiOrder extends Document {
  orderCode: string;
  pnr?: string;
  cityIata: string;
  serviceType: 'TAXI' | 'SHARED_BUS';
  tripCode?: string;
  customerEmail: string;
  seats: number;
  priceINR: number;
  status: 'CONFIRMED' | 'CANCELLED';
}

const TaxiOrderSchema = new Schema<ITaxiOrder>(
  {
    orderCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    pnr: { type: String, uppercase: true, trim: true },
    cityIata: { type: String, required: true, uppercase: true, trim: true },
    serviceType: { type: String, enum: ['TAXI', 'SHARED_BUS'], required: true },
    tripCode: String,
    customerEmail: { type: String, required: true, lowercase: true, trim: true },
    seats: { type: Number, default: 1, min: 1 },
    priceINR: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['CONFIRMED', 'CANCELLED'], default: 'CONFIRMED' },
  },
  { timestamps: true }
);

export const TaxiOrder = mongoose.model<ITaxiOrder>('TaxiOrder', TaxiOrderSchema);

export interface ILoyaltyAccount extends Document {
  userId: string;
  email: string;
  milesBalance: number;
  lifetimeMiles: number;
  tier: 'IVORY' | 'SILVER' | 'GOLD' | 'PLATINUM';
}

const LoyaltyAccountSchema = new Schema<ILoyaltyAccount>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    milesBalance: { type: Number, default: 0, min: 0 },
    lifetimeMiles: { type: Number, default: 0, min: 0 },
    tier: { type: String, enum: ['IVORY', 'SILVER', 'GOLD', 'PLATINUM'], default: 'IVORY' },
  },
  { timestamps: true }
);

export const LoyaltyAccount = mongoose.model<ILoyaltyAccount>('LoyaltyAccount', LoyaltyAccountSchema);

export interface ILoyaltyLedger extends Document {
  userId: string;
  entryType: 'EARN' | 'REDEEM' | 'EXPIRE';
  milesDelta: number;
  reference: string;
  reason: string;
}

const LoyaltyLedgerSchema = new Schema<ILoyaltyLedger>(
  {
    userId: { type: String, required: true, index: true },
    entryType: { type: String, enum: ['EARN', 'REDEEM', 'EXPIRE'], required: true },
    milesDelta: { type: Number, required: true },
    reference: { type: String, required: true },
    reason: { type: String, required: true },
  },
  { timestamps: true }
);

export const LoyaltyLedger = mongoose.model<ILoyaltyLedger>('LoyaltyLedger', LoyaltyLedgerSchema);

export interface IPromoCode extends Document {
  code: string;
  discountPct: number;
  maxDiscountINR: number;
  active: boolean;
  validUntil: Date;
}

const PromoCodeSchema = new Schema<IPromoCode>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    discountPct: { type: Number, required: true, min: 1, max: 80 },
    maxDiscountINR: { type: Number, required: true, min: 0 },
    active: { type: Boolean, default: true },
    validUntil: { type: Date, required: true },
  },
  { timestamps: true }
);

export const PromoCode = mongoose.model<IPromoCode>('PromoCode', PromoCodeSchema);

export interface IPassengerProfile extends Document {
  userId: string;
  email: string;
  fullName: string;
  passportLast4: string;
  encryptedPassport: string;
  passportIv: string;
  passportAuthTag: string;
}

const PassengerProfileSchema = new Schema<IPassengerProfile>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    fullName: { type: String, required: true },
    passportLast4: { type: String, required: true },
    encryptedPassport: { type: String, required: true },
    passportIv: { type: String, required: true },
    passportAuthTag: { type: String, required: true },
  },
  { timestamps: true }
);

export const PassengerProfile = mongoose.model<IPassengerProfile>('PassengerProfile', PassengerProfileSchema);

export interface IOtpCode extends Document {
  email: string;
  purpose: 'VERIFY_EMAIL' | 'RESET_PASSWORD';
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  consumed: boolean;
}

const OtpCodeSchema = new Schema<IOtpCode>(
  {
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    purpose: { type: String, enum: ['VERIFY_EMAIL', 'RESET_PASSWORD'], required: true },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    consumed: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const OtpCode = mongoose.model<IOtpCode>('OtpCode', OtpCodeSchema);
