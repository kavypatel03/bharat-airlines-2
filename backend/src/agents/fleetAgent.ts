import { AircraftTail } from '../models/Airworthiness';
import { FlightSchedule } from '../models/Commercial';
import type { AirlineAgent } from './types';

export const fleetAgent: AirlineAgent = {
  key: 'fleet',
  name: 'Fleet & Maintenance Agent',
  role: 'Tracks hours and cycles after flights, monitors inspections, and grounds tails with open NO_GO defects',
  defaultLimits: { checkIntervalHours: 500 },
  async run(ctx) {
    const tails = await AircraftTail.find();
    let updated = 0;
    let grounded = 0;
    let checksDue = 0;

    const arrivedCountByReg = new Map<string, number>();
    if (ctx.elapsedSimHours > 0) {
      const recentArrived = await FlightSchedule.find({
        status: 'ARRIVED',
        arrivalUtc: { $gt: ctx.previousSimTime, $lte: ctx.simTime },
      })
        .select('aircraftRegistration departureUtc arrivalUtc')
        .lean();

      for (const fl of recentArrived) {
        const hrs = Math.max(0.5, (fl.arrivalUtc.getTime() - fl.departureUtc.getTime()) / 3_600_000);
        arrivedCountByReg.set(
          fl.aircraftRegistration,
          (arrivedCountByReg.get(fl.aircraftRegistration) ?? 0) + hrs
        );
      }
    }

    for (const tail of tails) {
      const hasNoGo = tail.defects.some((d) => !d.resolved && d.severity === 'NO_GO');
      let changed = false;

      const addedHrs = arrivedCountByReg.get(tail.registration) ?? 0;
      if (addedHrs > 0) {
        tail.totalFlightHours = Math.round((tail.totalFlightHours + addedHrs) * 10) / 10;
        tail.totalCycles += 1;
        changed = true;
      }

      if (hasNoGo && tail.operationalStatus !== 'GROUNDED') {
        tail.operationalStatus = 'GROUNDED';
        grounded += 1;
        changed = true;
      }

      if (tail.nextInspectionDueAt.getTime() - ctx.simTime.getTime() < 7 * 86_400_000) {
        checksDue += 1;
      }

      if (changed) {
        await tail.save();
        updated += 1;
      }
    }

    await ctx.log({
      action: grounded > 0 ? 'AIRCRAFT_GROUNDED' : checksDue > 0 ? 'INSPECTION_DUE' : 'FLEET_MONITORED',
      reason: `Monitored ${tails.length} aircraft; updated ${updated}, grounded ${grounded}, inspections due within 7d: ${checksDue}.`,
      inputs: { tailCount: tails.length, elapsedSimHours: ctx.elapsedSimHours },
      result: { updated, grounded, checksDue },
      status: grounded > 0 ? 'WARNING' : 'OK',
      dataLabel: 'SIMULATED',
    });

    return { actions: updated, summary: `Fleet agent checked ${tails.length} tail(s), updated ${updated}.` };
  },
};
