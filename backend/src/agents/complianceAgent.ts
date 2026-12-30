import { FlightSchedule } from '../models/Commercial';
import { AircraftTail } from '../models/Airworthiness';
import type { AirlineAgent } from './types';

export const complianceAgent: AirlineAgent = {
  key: 'compliance',
  name: 'Compliance & Safety Gate Agent',
  role: 'Flags flights or fare offers that break safety, aircraft readiness, or pricing rules',
  defaultLimits: { blockZeroFares: true },
  async run(ctx) {
    const issues: string[] = [];
    const groundedRegs = new Set(
      (await AircraftTail.find({ operationalStatus: 'GROUNDED' }).select('registration').lean()).map((t) => t.registration)
    );

    const activeFlights = await FlightSchedule.find({
      status: { $in: ['SCHEDULED', 'BOARDING'] },
    }).lean();

    for (const fl of activeFlights) {
      if (groundedRegs.has(fl.aircraftRegistration)) {
        issues.push(`${fl.flightNumber} assigned to GROUNDED aircraft ${fl.aircraftRegistration}`);
      }
      if (ctx.limits.blockZeroFares && fl.baseFareINR <= 0) {
        issues.push(`${fl.flightNumber} has non-positive baseFareINR (${fl.baseFareINR})`);
      }
    }

    await ctx.log({
      action: issues.length > 0 ? 'COMPLIANCE_FLAG' : 'COMPLIANCE_CLEAR',
      reason:
        issues.length > 0
          ? `Flagged ${issues.length} rule violation(s): ${issues.slice(0, 3).join('; ')}`
          : `Checked ${activeFlights.length} active flight(s); zero compliance violations.`,
      inputs: { flightsChecked: activeFlights.length, groundedTails: groundedRegs.size },
      result: { issueCount: issues.length, sampleIssues: issues.slice(0, 5) },
      status: issues.length > 0 ? 'WARNING' : 'OK',
      dataLabel: 'SIMULATED',
    });

    return { actions: issues.length, summary: `Compliance agent found ${issues.length} issue(s).` };
  },
};
