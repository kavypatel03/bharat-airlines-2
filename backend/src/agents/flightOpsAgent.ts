import { FlightSchedule } from '../models/Commercial';
import { resolveLifecycleStatus } from '../core/flightLifecycle';
import type { AirlineAgent } from './types';

export const flightOpsAgent: AirlineAgent = {
  key: 'flight_ops',
  name: 'Flight Operations Agent',
  role: 'Advances flight lifecycle states (SCHEDULED -> CHECK_IN -> BOARDING -> DEPARTED -> AIRBORNE -> APPROACH -> LANDED -> TURNAROUND -> ARRIVED) with the simulation clock',
  defaultLimits: { boardingLeadMinutes: 45 },
  async run(ctx) {
    const candidates = await FlightSchedule.find({
      status: { $nin: ['CANCELLED', 'ARRIVED'] },
    }).limit(100);

    let transitioned = 0;
    for (const fl of candidates) {
      const nextStatus = resolveLifecycleStatus(fl, ctx.simTime);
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
