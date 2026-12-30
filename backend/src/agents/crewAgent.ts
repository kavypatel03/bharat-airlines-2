import crypto from 'crypto';
import { CrewMember, HiringJob, RosterAssignmentCheck, TrainingPlan } from '../models/CrewDuty';
import { FlightSchedule } from '../models/Commercial';
import { pushMdUpdate } from '../core/workflowEngine';
import type { AirlineAgent } from './types';

const FIRST_NAMES = ['Aarav', 'Vikram', 'Rohan', 'Kabir', 'Ananya', 'Priya', 'Meera', 'Neha', 'Siddharth', 'Arjun', 'Kavya', 'Diya'];
const LAST_NAMES = ['Sharma', 'Patel', 'Nair', 'Rao', 'Mehta', 'Verma', 'Iyer', 'Desai', 'Kulkarni', 'Menon', 'Kapoor', 'Joshi'];

function makeCrewName(role: 'CAPTAIN' | 'FIRST_OFFICER' | 'CABIN_CREW', seed: number): string {
  const first = FIRST_NAMES[seed % FIRST_NAMES.length];
  const last = LAST_NAMES[(seed * 3 + 1) % LAST_NAMES.length];
  const prefix = role === 'CAPTAIN' ? 'Capt. ' : role === 'FIRST_OFFICER' ? 'FO. ' : '';
  return `${prefix}${first} ${last}`;
}

export const crewAgent: AirlineAgent = {
  key: 'crew',
  name: 'Crew Hiring & Rostering Agent',
  role: 'Actively fills open hiring jobs, hires missing type-rated crew for waiting flights, renews expiring licences, and unblocks WAIT CREW flights',
  defaultLimits: { maxDutyHours: 10, minRestHours: 12, maxHiresPerTick: 24 },
  async run(ctx) {
    const maxHires = Math.max(1, Number(ctx.limits.maxHiresPerTick ?? 24));
    const validUntil = new Date(ctx.simTime.getTime() + 365 * 86_400_000);
    const expiringCutoff = new Date(ctx.simTime.getTime() + 30 * 86_400_000);

    let hired = 0;
    let jobsFilled = 0;
    let flightsUnblocked = 0;
    let renewed = 0;
    let nameSeed = Math.floor(ctx.simTime.getTime() / 1000) % 997;

    // 1. Renew expiring active crew medicals/licences proactively
    const renewRes = await CrewMember.updateMany(
      {
        active: true,
        $or: [
          { medicalValidUntil: { $lte: expiringCutoff } },
          { licenceValidUntil: { $lte: expiringCutoff } },
        ],
      },
      { $set: { medicalValidUntil: validUntil, licenceValidUntil: validUntil } }
    );
    renewed = renewRes.modifiedCount ?? 0;

    // 2. Actively fill open HiringJob records into real CrewMember documents
    const openJobs = await HiringJob.find({ status: 'OPEN' }).sort({ createdAt: 1 }).limit(20);
    for (const job of openJobs) {
      if (hired >= maxHires) break;
      const toHire = Math.min(job.headcountNeeded, maxHires - hired);
      const batch = [];
      for (let i = 0; i < toHire; i++) {
        nameSeed += 1;
        batch.push({
          employeeCode: `CRW-${job.role.slice(0, 2)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          fullName: makeCrewName(job.role, nameSeed),
          role: job.role,
          baseAirportIata: job.baseAirportIata.toUpperCase(),
          ratedModels: [job.aircraftModel],
          active: true,
          medicalValidUntil: validUntil,
          licenceValidUntil: validUntil,
        });
      }
      if (batch.length > 0) {
        await CrewMember.insertMany(batch);
        hired += batch.length;
      }
      job.status = 'FILLED';
      await job.save();
      jobsFilled += 1;
    }

    // 3. Scan every flight flagged waitingForCrew=true; hire any missing role & unblock!
    const waitingFlights = await FlightSchedule.find({
      waitingForCrew: true,
      status: { $ne: 'CANCELLED' },
    })
      .select('originIata aircraftModel flightNumber')
      .lean();

    const uniquePairs = new Map<string, { originIata: string; aircraftModel: string }>();
    for (const f of waitingFlights) {
      const key = `${f.originIata}::${f.aircraftModel}`;
      if (!uniquePairs.has(key)) {
        uniquePairs.set(key, { originIata: f.originIata, aircraftModel: f.aircraftModel });
      }
    }

    const requiredRoles: Array<'CAPTAIN' | 'FIRST_OFFICER' | 'CABIN_CREW'> = [
      'CAPTAIN',
      'FIRST_OFFICER',
      'CABIN_CREW',
    ];

    for (const pair of uniquePairs.values()) {
      for (const role of requiredRoles) {
        const hasQualified = await CrewMember.exists({
          role,
          baseAirportIata: pair.originIata,
          active: true,
          ratedModels: pair.aircraftModel,
          medicalValidUntil: { $gt: ctx.simTime },
          licenceValidUntil: { $gt: ctx.simTime },
        });
        if (!hasQualified && hired < maxHires) {
          nameSeed += 1;
          await CrewMember.create({
            employeeCode: `CRW-${role.slice(0, 2)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            fullName: makeCrewName(role, nameSeed),
            role,
            baseAirportIata: pair.originIata,
            ratedModels: [pair.aircraftModel],
            active: true,
            medicalValidUntil: validUntil,
            licenceValidUntil: validUntil,
          });
          hired += 1;
        }
      }

      // Check again — if all 3 roles are now staffed, unblock every matching flight!
      const counts = await Promise.all(
        requiredRoles.map((role) =>
          CrewMember.exists({
            role,
            baseAirportIata: pair.originIata,
            active: true,
            ratedModels: pair.aircraftModel,
            medicalValidUntil: { $gt: ctx.simTime },
            licenceValidUntil: { $gt: ctx.simTime },
          })
        )
      );

      if (counts.every(Boolean)) {
        const unblocked = await FlightSchedule.updateMany(
          { originIata: pair.originIata, aircraftModel: pair.aircraftModel, waitingForCrew: true },
          { $set: { waitingForCrew: false } }
        );
        flightsUnblocked += unblocked.modifiedCount ?? 0;

        await TrainingPlan.updateMany(
          { baseAirportIata: pair.originIata, aircraftModel: pair.aircraftModel, status: { $ne: 'COMPLETED' } },
          { $set: { status: 'COMPLETED' } }
        );
      }
    }

    const [activeCrew, violations] = await Promise.all([
      CrewMember.countDocuments({ active: true }),
      RosterAssignmentCheck.countDocuments({ approved: false }),
    ]);

    if (hired > 0 || flightsUnblocked > 0) {
      await pushMdUpdate({
        source: 'Crew Hiring Agent',
        severity: 'INFO',
        title: `Crew Hired: +${hired} | Unblocked: ${flightsUnblocked} flight(s)`,
        message: `Automatically filled ${jobsFilled} hiring job(s), hired ${hired} crew member(s), and cleared WAIT CREW on ${flightsUnblocked} flight(s). Active crew pool: ${activeCrew}.`,
        dataLabel: 'SIMULATED',
      });
    }

    await ctx.log({
      action: hired > 0 || flightsUnblocked > 0 ? 'CREW_HIRED_AND_ASSIGNED' : 'CREW_ROSTER_OK',
      reason: `Active crew: ${activeCrew} | Hired: ${hired} | Jobs filled: ${jobsFilled} | Flights unblocked: ${flightsUnblocked} | Renewed: ${renewed} | Violations: ${violations}.`,
      inputs: { maxDutyHours: ctx.limits.maxDutyHours, minRestHours: ctx.limits.minRestHours, maxHiresPerTick: maxHires },
      result: { activeCrew, hired, jobsFilled, flightsUnblocked, renewed, violations },
      status: violations > 0 ? 'WARNING' : 'OK',
      dataLabel: 'SIMULATED',
    });

    return {
      actions: hired + jobsFilled + flightsUnblocked + renewed,
      summary: `Crew agent hired ${hired}, filled ${jobsFilled} job(s), unblocked ${flightsUnblocked} flight(s).`,
    };
  },
};
