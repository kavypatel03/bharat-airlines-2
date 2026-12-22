import { Router } from 'express';
import { z } from 'zod';
import { CapaAction, HazardReport, SafetyIndicator } from '../models/Safety';
import { AircraftTail } from '../models/Airworthiness';
import { RosterAssignmentCheck } from '../models/CrewDuty';
import { DisruptionCase } from '../models/Disruption';
import { InventoryItem } from '../models/Procurement';
import { requireAuth, requireRoles, type AuthedRequest } from '../core/rbac';
import { wrapWithDataLabel } from '../core/dataEnvelope';
import { recordAuditEvent } from '../core/auditEngine';

export const phase3Router = Router();

const MD_DISRUPTION_COST_ESCALATION_INR = 250_000;

// =========================================================================
// 3.2 SAFETY MANAGEMENT SYSTEM (SMS)
// =========================================================================
phase3Router.get('/sms/hazards', requireAuth, requireRoles('MD', 'SAFETY', 'PILOT', 'ENGINEER', 'STATION_MANAGER'), async (req: AuthedRequest, res) => {
  const reports = await HazardReport.find().sort({ occurredAt: -1 }).lean();
  const sanitized = reports.map((r) => {
    if (r.confidential && req.user!.role !== 'SAFETY' && req.user!.role !== 'MD') {
      return { ...r, reporterName: 'CONFIDENTIAL' };
    }
    return r;
  });
  res.json(wrapWithDataLabel(sanitized, { dataLabel: 'MANUAL', source: 'sms-hazard-register' }));
});

phase3Router.post('/sms/hazards', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    reportCode: z.string().min(3),
    confidential: z.boolean().default(false),
    nonPunitiveRequested: z.boolean().default(true),
    stationOrRoute: z.string().min(2),
    category: z.enum(['FLIGHT_OPS', 'MAINTENANCE', 'GROUND_OPS', 'CABIN', 'SECURITY', 'WEATHER', 'CUSTOMER', 'OTHER']),
    description: z.string().min(5),
    severity: z.number().int().min(1).max(5),
    likelihood: z.number().int().min(1).max(5),
    riskOwner: z.string().min(2),
    correctionOfReportCode: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid hazard report payload.', details: parsed.error.flatten() });
    return;
  }

  const riskScore = parsed.data.severity * parsed.data.likelihood;
  const report = await HazardReport.create({
    ...parsed.data,
    reportCode: parsed.data.reportCode.toUpperCase(),
    reporterRole: req.user!.role,
    reporterName: parsed.data.confidential ? 'CONFIDENTIAL' : req.user!.fullName,
    riskScore,
    status: 'OPEN',
    dataLabel: 'MANUAL',
  });

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: parsed.data.confidential ? 'CONFIDENTIAL_REPORTER' : req.user!.fullName,
    module: 'SMS',
    action: 'HAZARD_REPORTED',
    entityType: 'HazardReport',
    entityId: report.reportCode,
    reason: `Risk score ${riskScore} (${parsed.data.severity}x${parsed.data.likelihood})`,
    outcome: 'SUCCESS',
    dataLabel: 'MANUAL',
  });

  res.status(201).json(wrapWithDataLabel(report, { dataLabel: 'MANUAL', source: 'sms-hazard-register' }));
});

phase3Router.post('/sms/capas', requireAuth, requireRoles('MD', 'SAFETY'), async (req, res) => {
  const schema = z.object({
    capaCode: z.string().min(3),
    hazardReportCode: z.string().min(3),
    rootCauseSummary: z.string().min(3),
    actionDescription: z.string().min(3),
    ownerName: z.string().min(2),
    dueDate: z.string().datetime(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid CAPA payload.', details: parsed.error.flatten() });
    return;
  }
  const capa = await CapaAction.create({
    ...parsed.data,
    capaCode: parsed.data.capaCode.toUpperCase(),
    hazardReportCode: parsed.data.hazardReportCode.toUpperCase(),
    dueDate: new Date(parsed.data.dueDate),
  });
  res.status(201).json(wrapWithDataLabel(capa, { dataLabel: 'MANUAL', source: 'sms-capa-register' }));
});

phase3Router.get('/sms/indicators', requireAuth, async (_req, res) => {
  const indicators = await SafetyIndicator.find().sort({ code: 1 }).lean();
  res.json(wrapWithDataLabel(indicators, { dataLabel: 'ESTIMATED', source: 'sms-spi-dashboard' }));
});

// =========================================================================
// 3.3 AIRWORTHINESS, TECH LOG & HARD DISPATCH BLOCKER
// =========================================================================
phase3Router.get('/airworthiness', requireAuth, requireRoles('MD', 'SAFETY', 'ENGINEER', 'PILOT'), async (_req, res) => {
  const tails = await AircraftTail.find().sort({ registration: 1 }).lean();
  res.json(wrapWithDataLabel(tails, { dataLabel: 'SIMULATED', source: 'airworthiness-control' }));
});

phase3Router.post('/airworthiness/:registration/defects', requireAuth, requireRoles('MD', 'ENGINEER', 'PILOT', 'SAFETY'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    defectCode: z.string().min(2),
    logType: z.enum(['TECH_LOG', 'CABIN_LOG']),
    description: z.string().min(3),
    severity: z.enum(['NO_GO', 'MEL_DEFERRED', 'CDL_DEFERRED', 'MINOR_INFO']),
    melCdlReference: z.string().optional(),
    expiryDate: z.string().datetime().optional(),
    operatingLimits: z.string().optional(),
    requiredPartSku: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid defect payload.', details: parsed.error.flatten() });
    return;
  }

  // Never invent MEL/CDL relief without a reference from operator-approved documents.
  if ((parsed.data.severity === 'MEL_DEFERRED' || parsed.data.severity === 'CDL_DEFERRED') && !parsed.data.melCdlReference) {
    res.status(400).json({
      error: 'MEL/CDL deferral requires an approved operator MEL/CDL document reference.',
    });
    return;
  }

  const tail = await AircraftTail.findOne({ registration: String(req.params.registration).toUpperCase() });
  if (!tail) {
    res.status(404).json({ error: 'Aircraft tail not found.' });
    return;
  }

  tail.defects.push({
    ...parsed.data,
    defectCode: parsed.data.defectCode.toUpperCase(),
    expiryDate: parsed.data.expiryDate ? new Date(parsed.data.expiryDate) : undefined,
    resolved: false,
    reportedAt: new Date(),
  });
  await tail.save();

  res.status(201).json(wrapWithDataLabel(tail, { dataLabel: 'MANUAL', source: 'tech-log' }));
});

phase3Router.post('/airworthiness/:registration/release', requireAuth, requireRoles('ENGINEER'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    releaseId: z.string().min(2),
    licenceNumber: z.string().min(4),
    inspectionType: z.enum(['DAILY', 'WEEKLY', 'A_CHECK', 'C_CHECK', 'D_CHECK', 'DEFECT_RECTIFICATION']),
    validUntil: z.string().datetime(),
    independentInspectionBy: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid maintenance release payload.', details: parsed.error.flatten() });
    return;
  }

  const tail = await AircraftTail.findOne({ registration: String(req.params.registration).toUpperCase() });
  if (!tail) {
    res.status(404).json({ error: 'Aircraft tail not found.' });
    return;
  }

  tail.releaseRecords.push({
    ...parsed.data,
    engineerName: req.user!.fullName,
    validUntil: new Date(parsed.data.validUntil),
    signedAt: new Date(),
  });
  await tail.save();
  res.status(201).json(wrapWithDataLabel(tail, { dataLabel: 'MANUAL', source: 'maintenance-release' }));
});

phase3Router.post('/airworthiness/:registration/check-dispatch', requireAuth, async (req, res) => {
  const tail = await AircraftTail.findOne({ registration: String(req.params.registration).toUpperCase() }).lean();
  if (!tail) {
    res.status(404).json({ error: 'Aircraft tail not found.' });
    return;
  }

  const now = new Date();
  const blockers: string[] = [];

  if (new Date(tail.nextInspectionDueAt) <= now) {
    blockers.push(`Required inspection expired on ${new Date(tail.nextInspectionDueAt).toISOString().slice(0, 10)}.`);
  }

  const validRelease = tail.releaseRecords.some(
    (r) => Boolean(r.licenceNumber) && new Date(r.validUntil) > now
  );
  if (!validRelease) {
    blockers.push('No valid licensed engineer release-to-service certificate on file.');
  }

  for (const defect of tail.defects) {
    if (defect.resolved) continue;
    if (defect.severity === 'NO_GO') {
      blockers.push(`Unresolved safety-critical NO_GO defect: ${defect.defectCode} (${defect.description}).`);
    }
    if ((defect.severity === 'MEL_DEFERRED' || defect.severity === 'CDL_DEFERRED') && defect.expiryDate && new Date(defect.expiryDate) <= now) {
      blockers.push(`Expired deferred defect: ${defect.defectCode}.`);
    }
    if (defect.requiredPartSku) {
      const part = await InventoryItem.findOne({ sku: defect.requiredPartSku.toUpperCase() }).lean();
      if (!part || part.quantityOnHand < 1) {
        blockers.push(`Required spare part unavailable for defect ${defect.defectCode}: ${defect.requiredPartSku}.`);
      }
    }
  }

  const dispatchAllowed = blockers.length === 0;
  res.status(dispatchAllowed ? 200 : 409).json(
    wrapWithDataLabel(
      { registration: tail.registration, dispatchAllowed, blockers },
      { dataLabel: 'REAL', source: 'airworthiness-dispatch-gate' }
    )
  );
});

// =========================================================================
// PROMPT C (CORE): CREW DUTY & REST (FDTL) ROSTER GATE
// =========================================================================
phase3Router.post('/crew/rosters/check', requireAuth, requireRoles('MD', 'SAFETY', 'PILOT'), async (req, res) => {
  const schema = z.object({
    rosterCode: z.string().min(2),
    flightNumber: z.string().min(2),
    crewMemberName: z.string().min(2),
    role: z.enum(['CAPTAIN', 'FIRST_OFFICER', 'CABIN_CREW']),
    aircraftModel: z.string().min(2),
    ratedModels: z.array(z.string()).default([]),
    plannedDutyHours: z.number().min(0),
    maxAllowedDutyHours: z.number().positive().default(10),
    restHoursBeforeDuty: z.number().min(0),
    minRequiredRestHours: z.number().positive().default(12),
    medicalValidUntil: z.string().datetime(),
    licenceValidUntil: z.string().datetime(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid roster check payload.', details: parsed.error.flatten() });
    return;
  }

  const now = new Date();
  const violations: string[] = [];
  if (parsed.data.plannedDutyHours > parsed.data.maxAllowedDutyHours) {
    violations.push(`Planned duty (${parsed.data.plannedDutyHours}h) exceeds limit (${parsed.data.maxAllowedDutyHours}h).`);
  }
  if (parsed.data.restHoursBeforeDuty < parsed.data.minRequiredRestHours) {
    violations.push(`Rest before duty (${parsed.data.restHoursBeforeDuty}h) is below minimum (${parsed.data.minRequiredRestHours}h).`);
  }
  if (!parsed.data.ratedModels.includes(parsed.data.aircraftModel)) {
    violations.push(`Crew member lacks type rating for ${parsed.data.aircraftModel}.`);
  }
  if (new Date(parsed.data.medicalValidUntil) <= now) {
    violations.push('Medical certificate is expired.');
  }
  if (new Date(parsed.data.licenceValidUntil) <= now) {
    violations.push('Crew licence is expired.');
  }

  const approved = violations.length === 0;
  const record = await RosterAssignmentCheck.create({
    ...parsed.data,
    rosterCode: parsed.data.rosterCode.toUpperCase(),
    flightNumber: parsed.data.flightNumber.toUpperCase(),
    medicalValidUntil: new Date(parsed.data.medicalValidUntil),
    licenceValidUntil: new Date(parsed.data.licenceValidUntil),
    approved,
    violations,
  });

  res.status(approved ? 200 : 409).json(
    wrapWithDataLabel(record, { dataLabel: 'REAL', source: 'crew-fdtl-gate' })
  );
});

// =========================================================================
// 3.7 DISRUPTION RECOVERY CENTRE (8-STEP WORKFLOW)
// =========================================================================
phase3Router.post('/disruptions', requireAuth, requireRoles('MD', 'SAFETY', 'STATION_MANAGER', 'PILOT'), async (req, res) => {
  const schema = z.object({
    caseCode: z.string().min(3),
    flightNumber: z.string().min(2),
    eventType: z.enum(['DELAY', 'CANCELLATION', 'DIVERSION', 'MISSED_CONNECTION', 'AIRPORT_CLOSURE', 'AIRCRAFT_CHANGE']),
    detectionSource: z.string().min(2),
    confidencePct: z.number().min(0).max(100).default(85),
    affectedPassengers: z.number().int().min(0),
    missedConnections: z.number().int().min(0).default(0),
    crewLegalityImpact: z.boolean().default(false),
    options: z.array(
      z.object({
        optionId: z.string(),
        label: z.string(),
        actionType: z.enum(['SWAP_AIRCRAFT', 'REVISED_DEPARTURE', 'REBOOK_OWN', 'REBOOK_PARTNER', 'REFUND', 'HOTEL_AND_MEAL']),
        estimatedCostINR: z.number().min(0),
        customerImpactScore: z.number().int().min(1).max(10),
        legalDutyMet: z.boolean(),
        operationalRisk: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
      })
    ).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid disruption payload.', details: parsed.error.flatten() });
    return;
  }

  const options = parsed.data.options.map((o) => ({
    ...o,
    requiresMdApproval: o.estimatedCostINR > MD_DISRUPTION_COST_ESCALATION_INR || !o.legalDutyMet || o.operationalRisk === 'HIGH',
  }));
  const minCost = Math.min(...options.map((o) => o.estimatedCostINR));

  const doc = await DisruptionCase.create({
    ...parsed.data,
    caseCode: parsed.data.caseCode.toUpperCase(),
    flightNumber: parsed.data.flightNumber.toUpperCase(),
    estimatedTotalCostINR: minCost,
    options,
    status: 'OPTIONS_READY',
    dataLabel: 'SIMULATED',
  });
  res.status(201).json(wrapWithDataLabel(doc, { dataLabel: 'SIMULATED', source: 'disruption-recovery-centre' }));
});

phase3Router.post('/disruptions/:caseCode/select-option', requireAuth, requireRoles('MD', 'STATION_MANAGER', 'SAFETY'), async (req: AuthedRequest, res) => {
  const schema = z.object({ optionId: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'optionId is required.' });
    return;
  }
  const doc = await DisruptionCase.findOne({ caseCode: String(req.params.caseCode).toUpperCase() });
  if (!doc) {
    res.status(404).json({ error: 'Disruption case not found.' });
    return;
  }
  const opt = doc.options.find((o) => o.optionId === parsed.data.optionId);
  if (!opt) {
    res.status(404).json({ error: 'Selected option not found.' });
    return;
  }
  if (!opt.legalDutyMet) {
    res.status(409).json({ error: 'Option violates mandatory legal passenger duty / compensation rules.' });
    return;
  }
  if (opt.requiresMdApproval && req.user!.role !== 'MD') {
    doc.selectedOptionId = opt.optionId;
    doc.status = 'PENDING_MD_APPROVAL';
    await doc.save();
    res.status(202).json(wrapWithDataLabel({ message: 'Escalated to MD for approval.', case: doc }, { dataLabel: 'MANUAL', source: 'disruption-recovery-centre' }));
    return;
  }
  doc.selectedOptionId = opt.optionId;
  doc.status = 'APPROVED';
  await doc.save();
  res.json(wrapWithDataLabel(doc, { dataLabel: 'MANUAL', source: 'disruption-recovery-centre' }));
});

phase3Router.post('/disruptions/:caseCode/reconcile', requireAuth, requireRoles('MD', 'FINANCE', 'STATION_MANAGER'), async (req, res) => {
  const schema = z.object({
    reconciledCostINR: z.number().min(0),
    resolutionHours: z.number().min(0),
    customerFeedbackScore: z.number().min(1).max(5).default(4),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid reconciliation payload.' });
    return;
  }
  const doc = await DisruptionCase.findOne({ caseCode: String(req.params.caseCode).toUpperCase() });
  if (!doc) {
    res.status(404).json({ error: 'Disruption case not found.' });
    return;
  }
  // Recovery score combines speed, missed connection penalty, and feedback.
  const speedPenalty = Math.min(parsed.data.resolutionHours * 4, 40);
  const connectionPenalty = Math.min(doc.missedConnections * 1.5, 25);
  const feedbackBonus = (parsed.data.customerFeedbackScore / 5) * 20;
  doc.reconciledCostINR = parsed.data.reconciledCostINR;
  doc.recoveryScore = Math.max(0, Math.min(100, Math.round(80 - speedPenalty - connectionPenalty + feedbackBonus)));
  doc.status = 'RECONCILED';
  await doc.save();
  res.json(wrapWithDataLabel(doc, { dataLabel: 'ESTIMATED', source: 'disruption-recovery-centre' }));
});
