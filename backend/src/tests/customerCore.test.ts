import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { seedFoundationData } from '../core/seedFoundation';
import { createApp } from '../server';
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
import { decryptPassport } from '../routes/customerCoreRoutes';

const app = createApp();
let token = '';

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await seedFoundationData();

  const login = await request(app).post('/api/v1/auth/login').send({
    email: env.mdInitialEmail,
    password: env.mdInitialPassword,
  });
  token = login.body.token;
});

beforeEach(async () => {
  await HotelContract.deleteMany({});
  await BusTrip.deleteMany({});
  await TaxiOrder.deleteMany({});
  await LoyaltyAccount.deleteMany({});
  await LoyaltyLedger.deleteMany({});
  await PromoCode.deleteMany({});
  await PassengerProfile.deleteMany({});
  await OtpCode.deleteMany({});
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Bharat Airlines 2.0 — Step 7 Customer Core Backend', () => {
  it('returns hotels with backup recommendation when full and only real comparison prices', async () => {
    await HotelContract.insertMany([
      {
        contractCode: 'HTL-DXB-1',
        cityIata: 'DXB',
        hotelName: 'Deira Transit Hotel',
        roomLimit: 10,
        roomsBooked: 10,
        pricePerNightINR: 6200,
        backupHotelName: 'Al Garhoud Stay',
        publicSitePriceINR: 7100,
        publicPriceCheckedDate: new Date('2027-01-01T00:00:00.000Z'),
      },
      {
        contractCode: 'HTL-DEL-1',
        cityIata: 'DEL',
        hotelName: 'Aerocity Suites',
        roomLimit: 20,
        roomsBooked: 3,
        pricePerNightINR: 4500,
        backupHotelName: 'Mahipalpur Inn',
      },
    ]);

    const res = await request(app).get('/api/v1/public/hotels');
    expect(res.status).toBe(200);
    const dxb = res.body.data.find((h: { cityIata: string }) => h.cityIata === 'DXB');
    const del = res.body.data.find((h: { cityIata: string }) => h.cityIata === 'DEL');
    expect(dxb.backupRecommended).toBe(true);
    expect(dxb.publicComparison.priceINR).toBe(7100);
    expect(del.backupRecommended).toBe(false);
    expect(del.publicComparison).toBeNull();
  });

  it('lowers shared bus price as seats fill up and validates promo codes', async () => {
    await BusTrip.create({
      tripCode: 'BUS-DEL-1',
      cityIata: 'DEL',
      routeLabel: 'DEL T3 -> Connaught Place',
      capacity: 10,
      bookedSeats: 0,
      basePricePerSeatINR: 600,
      minPricePerSeatINR: 300,
    });

    const before = await request(app).get('/api/v1/public/taxis-buses?city=DEL');
    expect(before.body.data[0].currentPricePerSeatINR).toBe(600);

    const book = await request(app).post('/api/v1/public/ground/book').send({
      serviceType: 'SHARED_BUS',
      cityIata: 'DEL',
      tripCode: 'BUS-DEL-1',
      customerEmail: 'pax@example.com',
      seats: 5,
    });
    expect(book.status).toBe(201);

    const after = await request(app).get('/api/v1/public/taxis-buses?city=DEL');
    expect(after.body.data[0].currentPricePerSeatINR).toBe(450);

    await PromoCode.create({
      code: 'ROYAL10',
      discountPct: 10,
      maxDiscountINR: 1000,
      validUntil: new Date(Date.now() + 86_400_000),
    });
    const promo = await request(app).get('/api/v1/public/promos/validate?code=ROYAL10&baseFareINR=15000');
    expect(promo.status).toBe(200);
    expect(promo.body.data.discountINR).toBe(1000);
  });

  it('tracks loyalty miles ledger, tier upgrades, and prevents overdraft', async () => {
    const earn = await request(app)
      .post('/api/v1/loyalty/earn')
      .set('Authorization', `Bearer ${token}`)
      .send({ miles: 12000, reference: 'PNR123', reason: 'DEL-LHR flight' });
    expect(earn.status).toBe(201);
    expect(earn.body.data.tier).toBe('SILVER');

    const overdraft = await request(app)
      .post('/api/v1/loyalty/redeem')
      .set('Authorization', `Bearer ${token}`)
      .send({ miles: 20000, reference: 'RED-1', reason: 'Attempt overdraft' });
    expect(overdraft.status).toBe(409);

    const redeem = await request(app)
      .post('/api/v1/loyalty/redeem')
      .set('Authorization', `Bearer ${token}`)
      .send({ miles: 2000, reference: 'RED-2', reason: 'Upgrade discount' });
    expect(redeem.status).toBe(200);
    expect(redeem.body.data.milesBalance).toBe(10000);
  });

  it('encrypts passport numbers with AES-256-GCM and verifies 6-digit OTP once', async () => {
    const save = await request(app)
      .post('/api/v1/customer/profile/passport')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullName: 'Aarav Sharma', passportNumber: 'Z9876543' });
    expect(save.status).toBe(200);
    expect(save.body.data.passportMasked).toBe('****6543');

    const raw = await PassengerProfile.findOne({ fullName: 'Aarav Sharma' }).lean();
    expect(raw?.encryptedPassport).not.toContain('Z9876543');
    expect(decryptPassport(raw!.encryptedPassport, raw!.passportIv, raw!.passportAuthTag)).toBe('Z9876543');

    const reqOtp = await request(app).post('/api/v1/auth/request-otp').send({ email: 'newpax@example.com', purpose: 'VERIFY_EMAIL' });
    expect(reqOtp.status).toBe(200);
    const code = reqOtp.body.data.devOtpPreview;
    expect(code).toMatch(/^\d{6}$/);

    const verify = await request(app).post('/api/v1/auth/verify-otp').send({ email: 'newpax@example.com', purpose: 'VERIFY_EMAIL', code });
    expect(verify.status).toBe(200);
    expect(verify.body.data.verified).toBe(true);

    // Replay blocked
    const replay = await request(app).post('/api/v1/auth/verify-otp').send({ email: 'newpax@example.com', purpose: 'VERIFY_EMAIL', code });
    expect(replay.status).toBe(404);
  });
});
