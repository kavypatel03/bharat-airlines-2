import { CrewMember, RosterAssignmentCheck } from '../models/CrewDuty';
import type { AirlineAgent } from './types';

export const crewAgent: AirlineAgent = {
  key: 'crew',
  name: 'Crew Rostering Agent',
  role: 'Monitors crew duty/rest violations and expiring medicals or licences',
  defaultLimits: { maxDutyHours: 10, minRestHours: 12 },
  async run(ctx) {
    const violations = await RosterAssignmentCheck.countDocuments({ approved: false });
    const expiringCutoff = new Date(ctx.simTime.getTime() + 30 * 86_400_000);
    const expiringCrew = await CrewMember.countDocuments({
      active: true,
      $or: [
        { medicalValidUntil: { $lte: expiringCutoff } },
        { licenceValidUntil: { $lte: expiringCutoff } },
      ],
    });
    const activeCrew = await CrewMember.countDocuments({ active: true });

    await ctx.log({
      action: violations > 0 || expiringCrew > 0 ? 'CREW_COMPLIANCE_WATCH' : 'CREW_ROSTER_OK',
      reason: `Active crew: ${activeCrew}; roster violations flagged: ${violations}; medical/licence expiring in 30d: ${expiringCrew}.`,
      inputs: { maxDutyHours: ctx.limits.maxDutyHours, minRestHours: ctx.limits.minRestHours },
      result: { activeCrew, violations, expiringCrew },
      status: violations > 0 ? 'WARNING' : 'OK',
      dataLabel: 'SIMULATED',
    });

    return { actions: violations + expiringCrew, summary: `Crew agent checked ${activeCrew} active crew.` };
  },
};
