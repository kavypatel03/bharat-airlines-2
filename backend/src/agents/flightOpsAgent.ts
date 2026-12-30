import { FlightSchedule } from '../models/Commercial';
import type { AirlineAgent } from './types';

export const flightOpsAgent: AirlineAgent = {
  key: 'flight_ops',
  name: 'Flight Operations Agent',
  role: 'Advances flight lifecycle states (SCHEDULED -> BOARDING -> DEPARTED -> ARRIVED) with the simulation clock',
  defaultLimits: { boardingLeadMinutes: 45 },
  async run(ctx) {
    const leadMs = Number(ctx.limits.boardingLeadMinutes ?? 45) * 60_000;
    const nowMs = ctx.simTime.getTime();
    const candidates = await FlightSchedule.find({
      status: { $in: ['SCHEDULED', 'BOARDING', 'DEPARTED', 'DELAYED'] },
    }).limit(50);

    let transitioned = 0;
    for (const fl of candidates) {
      const depMs = fl.departureUtc.getTime();
      const arrMs = fl.arrivalUtc.getTime();
      let nextStatus = fl.status;

      if (nowMs >= arrMs) {
        nextStatus = 'ARRIVED';
      } else if (nowMs >= depMs) {
        nextStatus = 'DEPARTED';
      } else if (nowMs >= depMs - leadMs) {
        nextStatus = 'BOARDING';
      }

      if (nextStatus !== fl.status) {
        fl.status = nextStatus;
        await fl.save();
        transitioned += 1;
      }
    }

    await ctx.log({
      action: transitioned > 0 ? 'FLIGHT_STATUS_ADVANCED' : 'FLIGHT_WATCH_STEADY',
      reason: `Watched ${candidates.length} active flight(s); transitioned ${transitioned} status(es) at ${ctx.simTime.toISOString()}.`,
      inputs: { watched: candidates.length, simTime: ctx.simTime.toISOString() },
      result: { transitioned },
      dataLabel: 'SIMULATED',
    });

    return { actions: transitioned, summary: `Flight ops transitioned ${transitioned} flight(s).` };
  },
};
