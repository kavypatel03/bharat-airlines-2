import { demandAgent } from './demandAgent';
import { pricingAgent } from './pricingAgent';
import { fleetAgent } from './fleetAgent';
import { crewAgent } from './crewAgent';
import { flightOpsAgent } from './flightOpsAgent';
import { cfoAgent } from './cfoAgent';
import { complianceAgent } from './complianceAgent';
import type { AirlineAgent } from './types';

export const ALL_AGENTS: AirlineAgent[] = [
  flightOpsAgent,
  demandAgent,
  pricingAgent,
  fleetAgent,
  crewAgent,
  cfoAgent,
  complianceAgent,
];
