import crypto from 'crypto';
import { BookingOrder, FlightSchedule } from '../models/Commercial';
import { postJournalEntry } from '../core/doubleEntryEngine';
import { resolveCabinFare, type CabinClass } from '../core/cabinPricing';
import type { AirlineAgent } from './types';

type Segment = 'STUDENT' | 'FAMILY' | 'CORPORATE' | 'SENIOR' | 'TOURIST' | 'MIGRANT_WORKER';

const SEGMENTS: Array<{ type: Segment; budgetINR: number; priceWeight: number; serviceWeight: number; loyaltyBonus: number }> = [
  { type: 'STUDENT', budgetINR: 15000, priceWeight: 0.85, serviceWeight: 0.15, loyaltyBonus: 0.12 },
  { type: 'FAMILY', budgetINR: 26000, priceWeight: 0.6, serviceWeight: 0.4, loyaltyBonus: 0.18 },
  { type: 'CORPORATE', budgetINR: 48000, priceWeight: 0.25, serviceWeight: 0.75, loyaltyBonus: 0.25 },
  { type: 'SENIOR', budgetINR: 28000, priceWeight: 0.45, serviceWeight: 0.55, loyaltyBonus: 0.18 },
  { type: 'TOURIST', budgetINR: 34000, priceWeight: 0.55, serviceWeight: 0.45, loyaltyBonus: 0.15 },
  { type: 'MIGRANT_WORKER', budgetINR: 16500, priceWeight: 0.88, serviceWeight: 0.12, loyaltyBonus: 0.1 },
];

function logisticChoiceProb(bharatPrice: number, competitorPrice: number, seg: (typeof SEGMENTS)[number]): number {
  const priceDiffNorm = (competitorPrice - bharatPrice) / Math.max(1000, competitorPrice);
  const serviceAdvantage = 0.14;
  const logit = seg.priceWeight * (priceDiffNorm * 4.5) + seg.serviceWeight * serviceAdvantage + seg.loyaltyBonus;
  return 1 / (1 + Math.exp(-logit));
}

function makeSimPnr(): string {
  return 'SM' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

export const demandAgent: AirlineAgent = {
  key: 'demand',
  name: 'Demand & Customer Choice Agent',
  role: 'Simulates passenger demand using a logistic choice model against competitor baselines',
  defaultLimits: { maxAttemptsPerTick: 3 },
  async run(ctx) {
    const maxAttempts = Math.max(1, Number(ctx.limits.maxAttemptsPerTick ?? 3));
    const flights = await FlightSchedule.find({
      status: { $in: ['SCHEDULED', 'BOARDING'] },
      seatsAvailable: { $gt: 0 },
    })
      .sort({ departureUtc: 1 })
      .limit(20)
      .lean();

    if (flights.length === 0) {
      await ctx.log({
        action: 'NO_OPEN_FLIGHTS',
        reason: 'No SCHEDULED or BOARDING flights with available seats.',
        status: 'OK',
      });
      return { actions: 0, summary: 'No open flights for demand simulation.' };
    }

    let booked = 0;
    for (let i = 0; i < maxAttempts; i++) {
      const flight = flights[(i + Math.floor(ctx.simTime.getTime() / 60_000)) % flights.length];
      const seg = SEGMENTS[(i + ctx.simTime.getUTCHours()) % SEGMENTS.length];
      const cabinClass: CabinClass =
        seg.type === 'CORPORATE'
          ? i % 2 === 0 ? 'BUSINESS' : 'PREMIUM_ECONOMY'
          : seg.type === 'TOURIST' && i % 2 === 1
            ? 'PREMIUM_ECONOMY'
            : 'ECONOMY';
      const quote = resolveCabinFare(flight, cabinClass);
      const baseFareINR = quote.baseFareINR;
      const taxINR = quote.taxINR;
      const totalINR = quote.totalPriceWithTaxesINR;
      const competitorINR = Math.round(totalINR * 1.05);
      const prob = logisticChoiceProb(totalINR, competitorINR, seg);

      if (totalINR <= seg.budgetINR && prob >= 0.45) {
        const reserved = await FlightSchedule.findOneAndUpdate(
          { _id: flight._id, seatsAvailable: { $gte: 1 } },
          { $inc: { seatsAvailable: -1 } },
          { returnDocument: 'after' }
        );
        if (!reserved) continue;

        const pnr = makeSimPnr();
        const je = await postJournalEntry({
          simDate: ctx.simTime,
          description: `ML simulated ticket (${seg.type}, ${cabinClass}) on ${flight.flightNumber} PNR ${pnr}`,
          sourceModule: 'ML_DEMAND_SIM',
          referenceType: 'BOOKING',
          referenceId: pnr,
          postedByRole: 'SYSTEM',
          postedByName: 'Demand & Customer Choice Agent',
          dataLabel: 'SIMULATED',
          lines: [
            { accountCode: '1010', debitINR: totalINR, creditINR: 0, memo: 'Simulated cash received' },
            { accountCode: '2100', debitINR: 0, creditINR: baseFareINR, memo: `Deferred ticket revenue (${cabinClass})` },
            { accountCode: '2200', debitINR: 0, creditINR: taxINR, memo: `GST payable (${quote.gstRatePct}%)` },
          ],
        });

        await BookingOrder.create({
          pnr,
          flightScheduleId: flight._id,
          flightNumber: flight.flightNumber,
          originIata: flight.originIata,
          destinationIata: flight.destinationIata,
          customerEmail: `${seg.type.toLowerCase()}.sim@bharatairlines.local`,
          passengers: [{ fullName: `${seg.type.replace('_', ' ')} Traveller (ML)` }],
          seatCount: 1,
          cabinClass,
          baseFareINR,
          taxINR,
          totalINR,
          paymentStatus: 'CAPTURED',
          ticketStatus: 'ISSUED',
          paymentLedgerEntryNumber: je.entryNumber,
          dataLabel: 'SIMULATED',
        });

        booked += 1;
        await ctx.log({
          action: 'TICKET_BOOKED',
          reason: `${seg.type} (${cabinClass}) chose ${flight.flightNumber} (p=${(prob * 100).toFixed(0)}% vs competitor INR ${competitorINR}).`,
          inputs: { flightNumber: flight.flightNumber, segment: seg.type, cabinClass, totalINR, competitorINR },
          result: { pnr, journalEntryNumber: je.entryNumber },
          dataLabel: 'SIMULATED',
        });
      }
    }

    if (booked === 0) {
      await ctx.log({
        action: 'DEMAND_SCAN',
        reason: `Evaluated ${maxAttempts} customer segment(s); none converted under budget/probability rules.`,
        inputs: { flightsScanned: flights.length },
      });
    }

    return { actions: booked, summary: `Demand agent booked ${booked} simulated ticket(s).` };
  },
};
