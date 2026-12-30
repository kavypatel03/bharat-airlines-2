import type { DataLabel } from '../models/DataSource';

export interface AgentRunContext {
  tickId: string;
  simTime: Date;
  previousSimTime: Date;
  elapsedSimHours: number;
  limits: Record<string, number | string | boolean>;
  log: (entry: {
    action: string;
    reason: string;
    inputs?: Record<string, unknown>;
    result?: Record<string, unknown>;
    status?: 'OK' | 'WARNING' | 'ERROR';
    dataLabel?: DataLabel;
  }) => Promise<void>;
}

export interface AirlineAgent {
  key: string;
  name: string;
  role: string;
  defaultLimits: Record<string, number | string | boolean>;
  run: (ctx: AgentRunContext) => Promise<{ actions: number; summary: string }>;
}
