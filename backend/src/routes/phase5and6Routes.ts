import { Router } from 'express';
import { z } from 'zod';
import { AiAgentGovernance, CargoBooking, CompetitorBenchmark, EmissionsRecord } from '../models/CargoAndIntel';
import { requireAuth, requireRoles } from '../core/rbac';
import { wrapWithDataLabel } from '../core/dataEnvelope';

export const phase5and6Router = Router();

// =========================================================================
// 3.6 CARGO, MAIL & BELLY-HOLD REVENUE
// =========================================================================
phase5and6Router.get('/cargo/bookings', requireAuth, requireRoles('MD', 'STATION_MANAGER', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const bookings = await CargoBooking.find().sort({ createdAt: -1 }).limit(100).lean();
  res.json(wrapWithDataLabel(bookings, { dataLabel: 'SIMULATED', source: 'cargo-belly-hold' }));
});

phase5and6Router.post('/cargo/bookings', requireAuth, requireRoles('MD', 'STATION_MANAGER', 'FINANCE'), async (req, res) => {
  const schema = z.object({
    awbNumber: z.string().min(4),
    flightNumber: z.string().min(2),
    routeCode: z.string().min(3),
    shipperName: z.string().min(2),
    consigneeName: z.string().min(2),
    category: z.enum(['GENERAL', 'EXPRESS', 'MAIL', 'PERISHABLE', 'PHARMA', 'VALUABLE', 'DANGEROUS_GOODS']),
    commodityDescription: z.string().min(3),
    actualWeightKg: z.number().positive(),
    volumeCbm: z.number().positive(),
    revenueINR: z.number().min(0),
    availableBellyCapacityKg: z.number().min(0),
    dgDeclarationOnFile: z.boolean().default(false),
    trainedStaffReviewerName: z.string().optional(),
    stationSupportsCategory: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cargo booking payload.', details: parsed.error.flatten() });
    return;
  }

  // Standard air cargo volumetric factor: 1 CBM = 167 kg
  const volumetricWeightKg = Math.round(parsed.data.volumeCbm * 167 * 100) / 100;
  const chargeableWeightKg = Math.max(parsed.data.actualWeightKg, volumetricWeightKg);

  const rejectionReasons: string[] = [];
  if (!parsed.data.stationSupportsCategory) {
    rejectionReasons.push(`Station/aircraft does not support ${parsed.data.category} handling.`);
  }
  if (parsed.data.actualWeightKg > parsed.data.availableBellyCapacityKg) {
    rejectionReasons.push(`Weight (${parsed.data.actualWeightKg} kg) exceeds available belly-hold capacity (${parsed.data.availableBellyCapacityKg} kg).`);
  }
  if (parsed.data.category === 'DANGEROUS_GOODS') {
    if (!parsed.data.dgDeclarationOnFile) {
      rejectionReasons.push('Dangerous goods declaration is missing.');
    }
    if (!parsed.data.trainedStaffReviewerName) {
      rejectionReasons.push('Trained human dangerous-goods reviewer sign-off is required. AI cannot accept DG alone.');
    }
  }

  const accepted = rejectionReasons.length === 0;
  const doc = await CargoBooking.create({
    ...parsed.data,
    awbNumber: parsed.data.awbNumber.toUpperCase(),
    flightNumber: parsed.data.flightNumber.toUpperCase(),
    routeCode: parsed.data.routeCode.toUpperCase(),
    chargeableWeightKg,
    accepted,
    rejectionReasons,
    dataLabel: 'SIMULATED',
  });

  res.status(accepted ? 201 : 409).json(
    wrapWithDataLabel(doc, { dataLabel: 'SIMULATED', source: 'cargo-belly-hold' })
  );
});

// =========================================================================
// 3.14 COMPETITOR INTELLIGENCE & WEIGHTED SCORING
// =========================================================================
phase5and6Router.get('/competitors', requireAuth, async (_req, res) => {
  const list = await CompetitorBenchmark.find().sort({ carrierCode: 1 }).lean();
  const formatted = list.map((c) => ({
    ...c,
    displayMetrics: {
      priceScore: c.metrics?.priceScore ?? 'Not available',
      journeyTimeScore: c.metrics?.journeyTimeScore ?? 'Not available',
      connectionQualityScore: c.metrics?.connectionQualityScore ?? 'Not available',
      scheduleConvenienceScore: c.metrics?.scheduleConvenienceScore ?? 'Not available',
      baggageScore: c.metrics?.baggageScore ?? 'Not available',
      seatProductScore: c.metrics?.seatProductScore ?? 'Not available',
      loyaltyScore: c.metrics?.loyaltyScore ?? 'Not available',
      serviceScore: c.metrics?.serviceScore ?? 'Not available',
    },
  }));
  res.json(wrapWithDataLabel(formatted, { dataLabel: 'ESTIMATED', source: 'competitor-intelligence' }));
});

phase5and6Router.post('/competitors/score', requireAuth, async (req, res) => {
  const schema = z.object({
    weights: z.record(z.number().min(0)).default({ serviceScore: 1, seatProductScore: 1, connectionQualityScore: 1 }),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid weight configuration.' });
    return;
  }

  const carriers = await CompetitorBenchmark.find().lean();
  const ranked = carriers.map((c) => {
    let weightedSum = 0;
    let weightTotal = 0;
    const missingMetrics: string[] = [];
    for (const [k, w] of Object.entries(parsed.data.weights)) {
      const val = (c.metrics as Record<string, number | undefined>)?.[k];
      if (typeof val === 'number') {
        weightedSum += val * w;
        weightTotal += w;
      } else {
        missingMetrics.push(k);
      }
    }
    return {
      carrierCode: c.carrierCode,
      carrierName: c.carrierName,
      dataLabel: c.dataLabel,
      weightedScore: weightTotal > 0 ? Math.round((weightedSum / weightTotal) * 10) / 10 : 'Not available',
      missingMetrics,
      sourceRef: c.sourceRef,
    };
  });

  res.json(wrapWithDataLabel(ranked, { dataLabel: 'ESTIMATED', source: 'competitor-intelligence' }));
});

// =========================================================================
// 3.11 SUSTAINABILITY, CO2 & PROOF-ONLY SAF CLAIMS
// =========================================================================
phase5and6Router.post('/sustainability/emissions', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (req, res) => {
  const schema = z.object({
    flightNumber: z.string().min(2),
    routeCode: z.string().min(3),
    fuelBurnKg: z.number().min(0),
    passengerSharePct: z.number().min(0).max(100).default(85),
    safClaimedPct: z.number().min(0).max(100).default(0),
    safEvidenceRef: z.string().optional(),
    offsetPurchasedKg: z.number().min(0).default(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid emissions payload.', details: parsed.error.flatten() });
    return;
  }

  // Never claim SAF use without proof (Prompt 3.11).
  if (parsed.data.safClaimedPct > 0 && !parsed.data.safEvidenceRef) {
    res.status(409).json({
      error: 'Cannot claim Sustainable Aviation Fuel (SAF) usage without supplier lifecycle evidence reference.',
    });
    return;
  }

  const co2Factor = 3.16;
  const totalCo2Kg = Math.round(parsed.data.fuelBurnKg * co2Factor * 100) / 100;
  const cargoSharePct = 100 - parsed.data.passengerSharePct;
  const passengerCo2Kg = Math.round(((totalCo2Kg * parsed.data.passengerSharePct) / 100) * 100) / 100;
  const cargoCo2Kg = Math.round(((totalCo2Kg * cargoSharePct) / 100) * 100) / 100;

  const doc = await EmissionsRecord.create({
    ...parsed.data,
    flightNumber: parsed.data.flightNumber.toUpperCase(),
    routeCode: parsed.data.routeCode.toUpperCase(),
    co2FactorKgPerKgFuel: co2Factor,
    totalCo2Kg,
    cargoSharePct,
    passengerCo2Kg,
    cargoCo2Kg,
    methodologyNote: 'Jet A-1 factor 3.16 kg CO2/kg fuel; offsets tracked separately from actual emissions reductions.',
    dataLabel: 'ESTIMATED',
  });

  res.status(201).json(wrapWithDataLabel(doc, { dataLabel: 'ESTIMATED', source: 'sustainability-engine' }));
});

// =========================================================================
// 3.13 REAL AIRLINE KPI LIBRARY
// =========================================================================
phase5and6Router.get('/kpis/library', requireAuth, (_req, res) => {
  const kpis = [
    { key: 'LOAD_FACTOR', name: 'Load Factor', formula: 'RPK / ASK', sourceFields: ['rpk', 'ask'], exclusions: 'Non-revenue staff positioning seats', dataLabel: 'ESTIMATED' },
    { key: 'YIELD', name: 'Passenger Yield', formula: 'Passenger Revenue / RPK', sourceFields: ['flownPassengerRevenueINR', 'rpk'], exclusions: 'Taxes, airport fees, cargo', dataLabel: 'ESTIMATED' },
    { key: 'RASK', name: 'RASK', formula: 'Total Operating Revenue / ASK', sourceFields: ['totalOperatingRevenueINR', 'ask'], exclusions: 'Non-operating FX gains', dataLabel: 'ESTIMATED' },
    { key: 'CASK', name: 'CASK', formula: 'Total Operating Cost / ASK', sourceFields: ['totalOperatingCostINR', 'ask'], exclusions: 'Capitalised aircraft purchases', dataLabel: 'ESTIMATED' },
    { key: 'CASK_EX_FUEL', name: 'CASK ex-Fuel', formula: '(Total Operating Cost - Fuel Cost) / ASK', sourceFields: ['totalOperatingCostINR', 'fuelCostINR', 'ask'], exclusions: 'Fuel burn variance', dataLabel: 'ESTIMATED' },
    { key: 'BELF', name: 'Break-Even Load Factor', formula: 'CASK / Yield', sourceFields: ['cask', 'yield'], exclusions: 'Ancillary/cargo offset shown separately', dataLabel: 'ESTIMATED' },
    { key: 'OTP_15', name: 'On-Time Performance (D15)', formula: 'Flights departing <= 15 mins late / Total Operated Flights', sourceFields: ['onTimeCount', 'operatedCount'], exclusions: 'Cancelled flights tracked under Completion Factor', dataLabel: 'SIMULATED' },
    { key: 'DISPATCH_REL', name: 'Technical Dispatch Reliability', formula: 'Departures without tech delay >15m or cancel / Total Departures', sourceFields: ['techDelays', 'operatedCount'], exclusions: 'Weather and ATC delays', dataLabel: 'SIMULATED' },
  ];
  res.json(wrapWithDataLabel(kpis, { dataLabel: 'MANUAL', source: 'airline-kpi-library' }));
});

// =========================================================================
// 3.15 AI GOVERNANCE & HALLUCINATION CONTROLS
// =========================================================================
phase5and6Router.get('/ai-governance', requireAuth, requireRoles('MD', 'SAFETY', 'FINANCE'), async (_req, res) => {
  const agents = await AiAgentGovernance.find().sort({ agentId: 1 }).lean();
  res.json(wrapWithDataLabel(agents, { dataLabel: 'MANUAL', source: 'ai-governance-registry' }));
});

phase5and6Router.post('/ai-governance/:agentId/action-check', requireAuth, async (req, res) => {
  const schema = z.object({
    requestedAction: z.string().min(2),
    amountINR: z.number().min(0).default(0),
    hasVerifiedData: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid governance check payload.' });
    return;
  }

  const agent = await AiAgentGovernance.findOne({ agentId: String(req.params.agentId).toUpperCase() }).lean();
  if (!agent) {
    res.status(404).json({ error: 'AI agent not registered in governance registry.' });
    return;
  }

  if (!parsed.data.hasVerifiedData) {
    res.status(409).json({
      allowed: false,
      response: 'I do not have verified data',
      reason: 'Hallucination control: refusing to invent prices, laws, slots, aircraft limits, or schedules.',
    });
    return;
  }

  if (agent.prohibitedActions.includes(parsed.data.requestedAction.toUpperCase())) {
    res.status(403).json({
      allowed: false,
      reason: `Action ${parsed.data.requestedAction} is strictly prohibited for AI agent ${agent.agentId}. Human approval required.`,
    });
    return;
  }

  if (parsed.data.amountINR > agent.humanApprovalLimitINR) {
    res.status(403).json({
      allowed: false,
      reason: `Amount INR ${parsed.data.amountINR} exceeds AI limit INR ${agent.humanApprovalLimitINR}. Escalate to MD inbox.`,
    });
    return;
  }

  res.json(wrapWithDataLabel({ allowed: true, agentId: agent.agentId }, { dataLabel: 'MANUAL', source: 'ai-governance-registry' }));
});
