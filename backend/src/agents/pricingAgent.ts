import { FlightSchedule } from '../models/Commercial';
import type { AirlineAgent } from './types';

function isPeakHolidayWindow(date: Date): boolean {
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  return (m === 12 && d >= 18) || (m === 1 && d <= 5) || (m === 10 && d >= 20) || (m === 11 && d <= 15);
}

export const pricingAgent: AirlineAgent = {
  key: 'pricing',
  name: 'Dynamic Pricing Agent',
  role: 'Adjusts fare buckets by load factor, days to departure, holiday windows, and competitor fare',
  defaultLimits: { minMultiplier: 0.9, maxMultiplier: 1.45 },
  async run(ctx) {
    const minMult = Number(ctx.limits.minMultiplier ?? 0.9);
    const maxMult = Number(ctx.limits.maxMultiplier ?? 1.45);

    const flights = await FlightSchedule.find({ status: 'SCHEDULED' }).limit(20);
    let adjusted = 0;

    for (const f of flights) {
      const soldRatio = f.seatsTotal > 0 ? (f.seatsTotal - f.seatsAvailable) / f.seatsTotal : 0;
      const daysToDep = Math.max(0, (f.departureUtc.getTime() - ctx.simTime.getTime()) / 86_400_000);
      const holiday = isPeakHolidayWindow(f.departureUtc);

      let mult = 1.0;
      if (soldRatio >= 0.75) mult += 0.18;
      else if (soldRatio >= 0.5) mult += 0.08;
      if (daysToDep <= 3) mult += 0.12;
      else if (daysToDep <= 7) mult += 0.05;
      if (holiday) mult += 0.08;
      mult = Math.min(maxMult, Math.max(minMult, mult));

      if (f.fareBuckets && f.fareBuckets.length > 0) {
        const nextFirst = Math.round(f.baseFareINR * mult);
        const currentFirst = f.fareBuckets[0].fareINR;
        if (Math.abs(nextFirst - currentFirst) >= 250) {
          const factor = nextFirst / Math.max(1, currentFirst);
          f.fareBuckets = f.fareBuckets.map((b) => ({
            code: b.code,
            cabin: b.cabin,
            seatsAllocated: b.seatsAllocated,
            fareINR: Math.round(b.fareINR * factor),
          }));
          await f.save();
          adjusted += 1;
        }
      }
    }

    await ctx.log({
      action: adjusted > 0 ? 'FARE_BUCKETS_ADJUSTED' : 'FARES_STABLE',
      reason:
        adjusted > 0
          ? `Adjusted fare buckets on ${adjusted} flight(s) based on seats sold, days to departure, and holiday demand.`
          : `Scanned ${flights.length} scheduled flight(s); fare buckets within optimal band.`,
      inputs: { flightsScanned: flights.length, minMult, maxMult },
      result: { adjusted },
      dataLabel: 'SIMULATED',
    });

    return { actions: adjusted, summary: `Pricing agent adjusted ${adjusted} flight(s).` };
  },
};
