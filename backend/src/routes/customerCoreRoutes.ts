import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  BusTrip,
  HotelContract,
  LoyaltyAccount,
  LoyaltyLedger,
  OtpCode,
  PassengerProfile,
  PromoCode,
  TaxiOrder,
} from '../models/CustomerCore';
import { requireAuth, type AuthedRequest } from '../core/rbac';
import { wrapWithDataLabel } from '../core/dataEnvelope';

export const customerCoreRouter = Router();

function getPassportKey(): Buffer {
  const raw = process.env.PASSPORT_ENCRYPTION_KEY || 'dev-only-bharat-airlines-passport-key-32b';
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptPassport(plain: string): { ciphertext: string; iv: string; authTag: string; last4: string } {
  const key = getPassportKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    last4: plain.slice(-4),
  };
}

export function decryptPassport(ciphertext: string, ivB64: string, authTagB64: string): string {
  const key = getPassportKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(authTagB64, 'base64'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]);
  return decrypted.toString('utf8');
}

function tierForLifetimeMiles(lifetimeMiles: number): 'IVORY' | 'SILVER' | 'GOLD' | 'PLATINUM' {
  if (lifetimeMiles >= 75000) return 'PLATINUM';
  if (lifetimeMiles >= 35000) return 'GOLD';
  if (lifetimeMiles >= 10000) return 'SILVER';
  return 'IVORY';
}

function computeSharedBusPrice(bus: { capacity: number; bookedSeats: number; basePricePerSeatINR: number; minPricePerSeatINR: number }): number {
  const fillRatio = bus.capacity > 0 ? Math.min(1, bus.bookedSeats / bus.capacity) : 0;
  const discount = (bus.basePricePerSeatINR - bus.minPricePerSeatINR) * fillRatio;
  return Math.round(bus.basePricePerSeatINR - discount);
}

// Public hotel contracts (only shows hotel site price when actually recorded with a date)
customerCoreRouter.get('/public/hotels', async (req, res) => {
  const city = typeof req.query.city === 'string' && req.query.city.trim() ? req.query.city.trim().toUpperCase() : undefined;
  const filter: Record<string, unknown> = { active: true };
  if (city) filter.cityIata = city;
  const hotels = await HotelContract.find(filter).sort({ cityIata: 1, pricePerNightINR: 1 }).lean();
  const items = hotels.map((h) => ({
    ...h,
    roomsRemaining: Math.max(0, h.roomLimit - h.roomsBooked),
    backupRecommended: h.roomsBooked >= h.roomLimit,
    publicComparison:
      typeof h.publicSitePriceINR === 'number' && h.publicPriceCheckedDate
        ? { priceINR: h.publicSitePriceINR, checkedDate: h.publicPriceCheckedDate }
        : null,
  }));
  res.json(wrapWithDataLabel(items, { dataLabel: 'MANUAL', source: 'hotel-contracts' }));
});

// Public shared buses (price drops as seats fill)
customerCoreRouter.get('/public/taxis-buses', async (req, res) => {
  const city = typeof req.query.city === 'string' && req.query.city.trim() ? req.query.city.trim().toUpperCase() : undefined;
  const filter: Record<string, unknown> = { active: true };
  if (city) filter.cityIata = city;
  const buses = await BusTrip.find(filter).lean();
  res.json(
    wrapWithDataLabel(
      buses.map((b) => ({
        ...b,
        seatsRemaining: Math.max(0, b.capacity - b.bookedSeats),
        currentPricePerSeatINR: computeSharedBusPrice(b),
      })),
      { dataLabel: 'MANUAL', source: 'ground-transport' }
    )
  );
});

customerCoreRouter.post('/public/ground/book', async (req, res) => {
  const schema = z.object({
    serviceType: z.enum(['TAXI', 'SHARED_BUS']),
    cityIata: z.string().length(3),
    customerEmail: z.string().email(),
    pnr: z.string().optional(),
    tripCode: z.string().optional(),
    seats: z.number().int().min(1).max(10).default(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ground booking payload.' });
    return;
  }

  let priceINR = 1200;
  if (parsed.data.serviceType === 'SHARED_BUS') {
    if (!parsed.data.tripCode) {
      res.status(400).json({ error: 'tripCode is required for SHARED_BUS booking.' });
      return;
    }
    const bus = await BusTrip.findOne({ tripCode: parsed.data.tripCode.toUpperCase(), active: true });
    if (!bus || bus.bookedSeats + parsed.data.seats > bus.capacity) {
      res.status(409).json({ error: 'Shared bus trip not found or insufficient seats.' });
      return;
    }
    priceINR = computeSharedBusPrice(bus) * parsed.data.seats;
    bus.bookedSeats += parsed.data.seats;
    await bus.save();
  }

  const order = await TaxiOrder.create({
    orderCode: `GRD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    pnr: parsed.data.pnr,
    cityIata: parsed.data.cityIata.toUpperCase(),
    serviceType: parsed.data.serviceType,
    tripCode: parsed.data.tripCode?.toUpperCase(),
    customerEmail: parsed.data.customerEmail,
    seats: parsed.data.seats,
    priceINR,
    status: 'CONFIRMED',
  });

  res.status(201).json(wrapWithDataLabel(order, { dataLabel: 'MANUAL', source: 'ground-transport' }));
});

customerCoreRouter.get('/public/promos/validate', async (req, res) => {
  const code = String(req.query.code || '').trim().toUpperCase();
  const baseFareINR = Number(req.query.baseFareINR || 0);
  if (!code) {
    res.status(400).json({ error: 'Provide promo code.' });
    return;
  }
  const promo = await PromoCode.findOne({ code, active: true, validUntil: { $gt: new Date() } }).lean();
  if (!promo) {
    res.status(404).json({ valid: false, error: 'Promo code is invalid or expired.' });
    return;
  }
  const rawDiscount = Math.round((baseFareINR * promo.discountPct) / 100);
  const discountINR = Math.min(rawDiscount, promo.maxDiscountINR);
  res.json(wrapWithDataLabel({ valid: true, code: promo.code, discountPct: promo.discountPct, discountINR }, { dataLabel: 'MANUAL', source: 'promo-codes' }));
});

// Loyalty miles ledger
customerCoreRouter.get('/loyalty/account', requireAuth, async (req: AuthedRequest, res) => {
  const account = await LoyaltyAccount.findOneAndUpdate(
    { userId: req.user!.userId },
    { $setOnInsert: { userId: req.user!.userId, email: req.user!.email, milesBalance: 0, lifetimeMiles: 0, tier: 'IVORY' } },
    { upsert: true, returnDocument: 'after' }
  );
  const ledger = await LoyaltyLedger.find({ userId: req.user!.userId }).sort({ createdAt: -1 }).limit(50).lean();
  res.json(wrapWithDataLabel({ account, ledger }, { dataLabel: 'REAL', source: 'loyalty-ledger' }));
});

customerCoreRouter.post('/loyalty/earn', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({ miles: z.number().int().positive(), reference: z.string().min(2), reason: z.string().min(2) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide miles, reference, and reason.' });
    return;
  }
  const account = await LoyaltyAccount.findOneAndUpdate(
    { userId: req.user!.userId },
    {
      $setOnInsert: { userId: req.user!.userId, email: req.user!.email },
      $inc: { milesBalance: parsed.data.miles, lifetimeMiles: parsed.data.miles },
    },
    { upsert: true, returnDocument: 'after' }
  );
  account.tier = tierForLifetimeMiles(account.lifetimeMiles);
  await account.save();
  await LoyaltyLedger.create({
    userId: req.user!.userId,
    entryType: 'EARN',
    milesDelta: parsed.data.miles,
    reference: parsed.data.reference,
    reason: parsed.data.reason,
  });
  res.status(201).json(wrapWithDataLabel(account, { dataLabel: 'REAL', source: 'loyalty-ledger' }));
});

customerCoreRouter.post('/loyalty/redeem', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({ miles: z.number().int().positive(), reference: z.string().min(2), reason: z.string().min(2) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide miles, reference, and reason.' });
    return;
  }
  const updated = await LoyaltyAccount.findOneAndUpdate(
    { userId: req.user!.userId, milesBalance: { $gte: parsed.data.miles } },
    { $inc: { milesBalance: -parsed.data.miles } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    res.status(409).json({ error: 'Insufficient miles balance.' });
    return;
  }
  await LoyaltyLedger.create({
    userId: req.user!.userId,
    entryType: 'REDEEM',
    milesDelta: -parsed.data.miles,
    reference: parsed.data.reference,
    reason: parsed.data.reason,
  });
  res.json(wrapWithDataLabel(updated, { dataLabel: 'REAL', source: 'loyalty-ledger' }));
});

// AES-256-GCM encrypted passport profile
customerCoreRouter.post('/customer/profile/passport', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({ fullName: z.string().min(2), passportNumber: z.string().min(5).max(20) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide fullName and valid passportNumber.' });
    return;
  }
  const enc = encryptPassport(parsed.data.passportNumber.trim().toUpperCase());
  const profile = await PassengerProfile.findOneAndUpdate(
    { userId: req.user!.userId },
    {
      $set: {
        userId: req.user!.userId,
        email: req.user!.email,
        fullName: parsed.data.fullName.trim(),
        passportLast4: enc.last4,
        encryptedPassport: enc.ciphertext,
        passportIv: enc.iv,
        passportAuthTag: enc.authTag,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
  res.json(
    wrapWithDataLabel(
      { userId: profile.userId, fullName: profile.fullName, passportMasked: `****${profile.passportLast4}` },
      { dataLabel: 'REAL', source: 'encrypted-profile' }
    )
  );
});

customerCoreRouter.get('/customer/profile/passport', requireAuth, async (req: AuthedRequest, res) => {
  const profile = await PassengerProfile.findOne({ userId: req.user!.userId }).lean();
  if (!profile) {
    res.status(404).json({ error: 'Passport profile not found.' });
    return;
  }
  res.json(
    wrapWithDataLabel(
      { userId: profile.userId, fullName: profile.fullName, passportMasked: `****${profile.passportLast4}` },
      { dataLabel: 'REAL', source: 'encrypted-profile' }
    )
  );
});

// 6-digit OTP request & verification (10-minute expiry, SHA-256 hashed, max 5 attempts)
customerCoreRouter.post('/auth/request-otp', async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    purpose: z.enum(['VERIFY_EMAIL', 'RESET_PASSWORD']).default('VERIFY_EMAIL'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid email.' });
    return;
  }
  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  await OtpCode.create({
    email: parsed.data.email.toLowerCase(),
    purpose: parsed.data.purpose,
    codeHash,
    expiresAt: new Date(Date.now() + 10 * 60_000),
    attempts: 0,
    consumed: false,
  });

  // Never expose OTP code in production responses; email provider integration attaches here via env.
  res.json(
    wrapWithDataLabel(
      {
        sent: true,
        expiresInMinutes: 10,
        ...(process.env.NODE_ENV !== 'production' ? { devOtpPreview: code } : {}),
      },
      { dataLabel: 'REAL', source: 'otp-service' }
    )
  );
});

customerCoreRouter.post('/auth/verify-otp', async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    purpose: z.enum(['VERIFY_EMAIL', 'RESET_PASSWORD']).default('VERIFY_EMAIL'),
    code: z.string().length(6),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide email and 6-digit code.' });
    return;
  }
  const record = await OtpCode.findOne({
    email: parsed.data.email.toLowerCase(),
    purpose: parsed.data.purpose,
    consumed: false,
    expiresAt: { $gt: new Date() },
  }).sort({ createdAt: -1 });

  if (!record) {
    res.status(404).json({ error: 'No active verification code found.' });
    return;
  }
  if (record.attempts >= 5) {
    res.status(429).json({ error: 'Too many invalid attempts. Request a new code.' });
    return;
  }

  const submittedHash = crypto.createHash('sha256').update(parsed.data.code).digest('hex');
  if (submittedHash !== record.codeHash) {
    record.attempts += 1;
    await record.save();
    res.status(401).json({ error: 'Invalid verification code.' });
    return;
  }

  record.consumed = true;
  await record.save();
  res.json(wrapWithDataLabel({ verified: true, email: record.email }, { dataLabel: 'REAL', source: 'otp-service' }));
});
