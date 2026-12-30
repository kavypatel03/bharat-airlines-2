import crypto from 'crypto';
import { SimulationClock } from '../models/SimulationClock';
import { AgentActivityLog, AgentControl } from '../models/AgentActivityLog';
import { ALL_AGENTS } from '../agents';
import { processDueEmis } from './loanEngine';

export interface RunTickOptions {
  /** Optional explicit wall time (defaults to new Date()). */
  now?: Date;
  /** Optional override to advance simulation time explicitly (e.g., in tests or manual catch-up). */
  advanceSimHours?: number;
  /** Max wall time budget in ms before stopping cleanly to continue next tick (default 7500ms). */
  maxDurationMs?: number;
}

export interface RunTickResult {
  tickId: string;
  skipped: boolean;
  reason?: string;
  previousSimTime?: string;
  simTime?: string;
  elapsedSimHours: number;
  agentsRun: string[];
  agentsSkipped: string[];
  stoppedEarly: boolean;
  durationMs: number;
  errors: Array<{ agent: string; message: string }>;
}

const LOCK_TTL_MS = 30_000;

export async function ensureAgentControls(): Promise<void> {
  for (const agent of ALL_AGENTS) {
    await AgentControl.updateOne(
      { agentKey: agent.key },
      {
        $setOnInsert: {
          agentKey: agent.key,
          name: agent.name,
          role: agent.role,
          paused: false,
          limits: agent.defaultLimits,
          runCount: 0,
          lastError: null,
        },
      },
      { upsert: true }
    );
  }
}

export async function runTick(options: RunTickOptions = {}): Promise<RunTickResult> {
  const startedAtMs = Date.now();
  const now = options.now ?? new Date();
  const maxDurationMs = options.maxDurationMs ?? 7500;
  const tickId = `TICK-${now.getTime()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const lockOwner = `${process.pid}-${tickId}`;

  // Ensure singleton clock exists
  await SimulationClock.updateOne(
    { singletonKey: 'GLOBAL_CLOCK' },
    {
      $setOnInsert: {
        singletonKey: 'GLOBAL_CLOCK',
        simTime: new Date('2027-01-01T00:00:00.000Z'),
        mode: 'REAL_TIME',
        speedMultiplier: 60,
        lastUpdatedWallTime: now,
        totalTicks: 0,
      },
    },
    { upsert: true }
  );

  // Atomic lock acquisition (respects expiry so crashed workers never deadlock)
  const locked = await SimulationClock.findOneAndUpdate(
    {
      singletonKey: 'GLOBAL_CLOCK',
      $or: [
        { lockOwner: null },
        { lockOwner: { $exists: false } },
        { lockExpiresAt: { $lte: now } },
      ],
    },
    {
      $set: {
        lockOwner,
        lockExpiresAt: new Date(now.getTime() + LOCK_TTL_MS),
      },
    },
    { returnDocument: 'after' }
  );

  if (!locked) {
    return {
      tickId,
      skipped: true,
      reason: 'Another tick holds the simulation lock.',
      elapsedSimHours: 0,
      agentsRun: [],
      agentsSkipped: [],
      stoppedEarly: false,
      durationMs: Date.now() - startedAtMs,
      errors: [],
    };
  }

  const agentsRun: string[] = [];
  const agentsSkipped: string[] = [];
  const errors: Array<{ agent: string; message: string }> = [];
  let stoppedEarly = false;

  const previousSimTime = new Date(locked.simTime);
  let elapsedSimHours = 0;

  if (typeof options.advanceSimHours === 'number' && options.advanceSimHours > 0) {
    elapsedSimHours = options.advanceSimHours;
  } else if (locked.mode !== 'PAUSED') {
    const lastWall = locked.lastTickAt ?? locked.lastUpdatedWallTime ?? now;
    const realElapsedMs = Math.max(0, now.getTime() - new Date(lastWall).getTime());
    const speed = Math.max(1, locked.speedMultiplier || 1);
    elapsedSimHours = (realElapsedMs * speed) / 3_600_000;
  }

  const nextSimTime = new Date(previousSimTime.getTime() + elapsedSimHours * 3_600_000);

  try {
    await ensureAgentControls();
    await processDueEmis(nextSimTime);
    const controls = await AgentControl.find().lean();
    const controlMap = new Map(controls.map((c) => [c.agentKey, c]));

    for (const agent of ALL_AGENTS) {
      if (Date.now() - startedAtMs >= maxDurationMs) {
        stoppedEarly = true;
        agentsSkipped.push(agent.key);
        continue;
      }

      const control = controlMap.get(agent.key);
      if (control?.paused) {
        agentsSkipped.push(agent.key);
        continue;
      }

      try {
        await agent.run({
          tickId,
          simTime: nextSimTime,
          previousSimTime,
          elapsedSimHours,
          limits: control?.limits ?? agent.defaultLimits,
          log: async (entry) => {
            await AgentActivityLog.create({
              tickId,
              agent: agent.key,
              action: entry.action,
              reason: entry.reason,
              inputs: entry.inputs,
              result: entry.result,
              status: entry.status ?? 'OK',
              simTime: nextSimTime,
              dataLabel: entry.dataLabel ?? 'SIMULATED',
            });
          },
        });

        await AgentControl.updateOne(
          { agentKey: agent.key },
          { $set: { lastRunAt: now, lastError: null }, $inc: { runCount: 1 } }
        );
        agentsRun.push(agent.key);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errors.push({ agent: agent.key, message });
        await AgentControl.updateOne(
          { agentKey: agent.key },
          { $set: { lastRunAt: now, lastError: message } }
        );
        await AgentActivityLog.create({
          tickId,
          agent: agent.key,
          action: 'AGENT_ERROR',
          reason: message,
          status: 'ERROR',
          simTime: nextSimTime,
          dataLabel: 'SIMULATED',
        });
      }
    }

    await SimulationClock.updateOne(
      { singletonKey: 'GLOBAL_CLOCK', lockOwner },
      {
        $set: {
          simTime: nextSimTime,
          lastTickAt: now,
          lastUpdatedWallTime: now,
        },
        $inc: { totalTicks: 1 },
      }
    );
  } finally {
    await SimulationClock.updateOne(
      { singletonKey: 'GLOBAL_CLOCK', lockOwner },
      { $set: { lockOwner: null, lockExpiresAt: null } }
    );
  }

  return {
    tickId,
    skipped: false,
    previousSimTime: previousSimTime.toISOString(),
    simTime: nextSimTime.toISOString(),
    elapsedSimHours,
    agentsRun,
    agentsSkipped,
    stoppedEarly,
    durationMs: Date.now() - startedAtMs,
    errors,
  };
}
