import { Router } from 'express';
import { z } from 'zod';
import { CommercialLaunchState, READINESS_STATUSES, ReadinessItem } from '../models/Readiness';
import { Station } from '../models/Station';
import { TrafficRight } from '../models/TrafficRight';
import { InventoryItem, PurchaseOrder, Vendor } from '../models/Procurement';
import { requireAuth, requireRoles, type AuthedRequest } from '../core/rbac';
import { wrapWithDataLabel } from '../core/dataEnvelope';
import { recordAuditEvent } from '../core/auditEngine';
import { idempotencyMiddleware } from '../core/idempotency';

export const phase2Router = Router();

const MD_PO_APPROVAL_THRESHOLD_INR = 500_000;

// =========================================================================
// 3.1 AIRLINE LAUNCH & AOC READINESS GATE
// =========================================================================
async function evaluateLaunchGate() {
  const mandatoryItems = await ReadinessItem.find({ mandatory: true }).lean();
  const now = new Date();
  const blockers: string[] = [];

  for (const item of mandatoryItems) {
    if (item.status !== 'APPROVED') {
      blockers.push(`${item.itemCode}: status is ${item.status} (must be APPROVED).`);
      continue;
    }
    if (!item.evidenceVerified || !item.evidenceFileRef) {
      blockers.push(`${item.itemCode}: missing verified evidence file.`);
    }
    if (item.expiryDate && new Date(item.expiryDate) <= now) {
      blockers.push(`${item.itemCode}: evidence expired on ${new Date(item.expiryDate).toISOString().slice(0, 10)}.`);
    }
  }

  return {
    passed: mandatoryItems.length > 0 && blockers.length === 0,
    totalMandatory: mandatoryItems.length,
    approvedCount: mandatoryItems.filter((i) => i.status === 'APPROVED' && i.evidenceVerified).length,
    blockers,
    legalDisclaimer:
      'This simulator does not provide legal certification. A qualified aviation lawyer and aviation consultants must validate all launch requirements.',
  };
}

phase2Router.get('/readiness', requireAuth, async (_req, res) => {
  const items = await ReadinessItem.find().sort({ itemCode: 1 }).lean();
  const launchState = await CommercialLaunchState.findOne({ singletonKey: 'LAUNCH_GATE' }).lean();
  const gate = await evaluateLaunchGate();
  res.json(
    wrapWithDataLabel(
      { items, launchState, gate },
      { dataLabel: 'MANUAL', source: 'launch-readiness-register' }
    )
  );
});

phase2Router.patch('/readiness/:itemCode', requireAuth, requireRoles('MD', 'SAFETY', 'ENGINEER', 'STATION_MANAGER', 'FINANCE'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    status: z.enum(READINESS_STATUSES),
    evidenceFileRef: z.string().optional(),
    evidenceVerified: z.boolean().optional(),
    expiryDate: z.string().datetime().optional(),
    note: z.string().min(2).default('Status updated'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid readiness update payload.', details: parsed.error.flatten() });
    return;
  }

  const item = await ReadinessItem.findOne({ itemCode: String(req.params.itemCode).toUpperCase() });
  if (!item) {
    res.status(404).json({ error: 'Readiness item not found.' });
    return;
  }

  if (parsed.data.status === 'APPROVED' && req.user!.role !== 'MD' && req.user!.role !== 'SAFETY') {
    res.status(403).json({ error: 'Only MD or Safety leadership may mark a launch item APPROVED.' });
    return;
  }

  const fromStatus = item.status;
  item.status = parsed.data.status;
  if (parsed.data.evidenceFileRef !== undefined) item.evidenceFileRef = parsed.data.evidenceFileRef;
  if (parsed.data.evidenceVerified !== undefined) {
    item.evidenceVerified = parsed.data.evidenceVerified;
    item.dataLabel = parsed.data.evidenceVerified ? 'REAL' : 'UNVERIFIED';
    item.planningAssumption = !parsed.data.evidenceVerified;
  }
  if (parsed.data.expiryDate) item.expiryDate = new Date(parsed.data.expiryDate);
  if (parsed.data.status === 'APPROVED') {
    item.reviewerName = req.user!.fullName;
    item.reviewedAt = new Date();
  }
  item.history.push({
    at: new Date(),
    actorName: req.user!.fullName,
    actorRole: req.user!.role,
    fromStatus,
    toStatus: item.status,
    note: parsed.data.note,
  });
  await item.save();

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'LAUNCH_READINESS',
    action: 'ITEM_UPDATED',
    entityType: 'ReadinessItem',
    entityId: item.itemCode,
    reason: `${fromStatus} -> ${item.status}: ${parsed.data.note}`,
    outcome: 'SUCCESS',
    dataLabel: item.dataLabel,
  });

  res.json(wrapWithDataLabel(item, { dataLabel: item.dataLabel, source: 'launch-readiness-register' }));
});

phase2Router.post('/readiness/start-commercial-operations', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const gate = await evaluateLaunchGate();
  await CommercialLaunchState.findOneAndUpdate(
    { singletonKey: 'LAUNCH_GATE' },
    {
      lastGateCheckAt: new Date(),
      lastGatePassed: gate.passed,
      lastGateBlockers: gate.blockers,
      ...(gate.passed
        ? { commercialOperationsStarted: true, startedAt: new Date(), startedByName: req.user!.fullName }
        : {}),
    },
    { upsert: true, new: true }
  );

  await recordAuditEvent({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    actorName: req.user!.fullName,
    module: 'LAUNCH_READINESS',
    action: 'START_COMMERCIAL_OPERATIONS',
    reason: gate.passed ? 'All mandatory launch items approved and verified.' : 'Blocked by incomplete/expired/unverified launch items.',
    outcome: gate.passed ? 'SUCCESS' : 'BLOCKED',
    details: { blockers: gate.blockers },
    dataLabel: 'MANUAL',
  });

  if (!gate.passed) {
    res.status(409).json({
      error: 'Launch gate blocked: cannot start commercial operations until all mandatory items are approved, verified, and unexpired.',
      gate,
    });
    return;
  }

  res.json(wrapWithDataLabel({ commercialOperationsStarted: true, gate }, { dataLabel: 'MANUAL', source: 'launch-readiness-gate' }));
});

// =========================================================================
// 3.4 STATION MANAGEMENT & GROUND OPS CONTRACTS
// =========================================================================
phase2Router.get('/stations', requireAuth, async (_req, res) => {
  const stations = await Station.find().sort({ iata: 1 }).lean();
  const enriched = stations.map((s) => {
    const total = s.openingChecklist.length;
    const done = s.openingChecklist.filter((c) => c.completed).length;
    const readinessScorePct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { ...s, readinessScorePct };
  });
  res.json(wrapWithDataLabel(enriched, { dataLabel: 'SIMULATED', source: 'station-management' }));
});

phase2Router.post('/stations/:iata/slots/check', requireAuth, async (req, res) => {
  const schema = z.object({
    season: z.string().min(2),
    movementType: z.enum(['ARRIVAL', 'DEPARTURE']),
    timeUtc: z.string().regex(/^\d{2}:\d{2}$/),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide season, movementType, and timeUtc (HH:MM).' });
    return;
  }

  const station = await Station.findOne({ iata: String(req.params.iata).toUpperCase() }).lean();
  if (!station) {
    res.status(404).json({ error: 'Station not found.' });
    return;
  }

  const approvedSlot = station.slots.find(
    (sl) =>
      sl.season === parsed.data.season &&
      sl.movementType === parsed.data.movementType &&
      sl.timeUtc === parsed.data.timeUtc &&
      sl.status === 'APPROVED' &&
      Boolean(sl.evidenceRef)
  );

  res.json(
    wrapWithDataLabel(
      {
        stationIata: station.iata,
        available: Boolean(approvedSlot),
        reason: approvedSlot
          ? 'Approved slot with archived evidence found.'
          : 'No approved slot with verified evidence exists for this time. Schedule blocked.',
        slot: approvedSlot ?? null,
      },
      { dataLabel: approvedSlot ? 'REAL' : 'UNVERIFIED', source: 'station-slot-register' }
    )
  );
});

// =========================================================================
// 3.5 AIR TRAFFIC RIGHTS & ROUTE PERMISSIONS
// =========================================================================
phase2Router.get('/traffic-rights', requireAuth, async (_req, res) => {
  const rights = await TrafficRight.find().sort({ routeCode: 1 }).lean();
  res.json(wrapWithDataLabel(rights, { dataLabel: 'UNVERIFIED', source: 'traffic-rights-register' }));
});

phase2Router.post('/traffic-rights/:routeCode/check-launch', requireAuth, async (req, res) => {
  const right = await TrafficRight.findOne({ routeCode: String(req.params.routeCode).toUpperCase() }).lean();
  if (!right) {
    res.status(404).json({
      allowed: false,
      status: 'NOT_VERIFIED',
      error: 'Route permission record not found. Blocked until reviewed.',
    });
    return;
  }

  const blockers: string[] = [];
  if (right.status !== 'APPROVED') blockers.push(`Traffic right status is ${right.status}.`);
  if (!right.evidenceRef) blockers.push('Missing bilateral/authority approval evidence.');
  if (right.expiryDate && new Date(right.expiryDate) <= new Date()) blockers.push('Traffic right approval has expired.');
  if (right.isInternational) {
    if (!right.originSlotApproved) blockers.push('Origin airport slot is not approved.');
    if (!right.destinationSlotApproved) blockers.push('Destination airport slot is not approved.');
    if (!right.overflightPermitsApproved) blockers.push('Overflight permits are not approved.');
    if (!right.landingPermitApproved) blockers.push('Landing permit is not approved.');
  }

  const allowed = blockers.length === 0;
  res.status(allowed ? 200 : 409).json(
    wrapWithDataLabel(
      { routeCode: right.routeCode, allowed, status: right.status, blockers },
      { dataLabel: allowed ? 'REAL' : 'UNVERIFIED', source: 'traffic-rights-register' }
    )
  );
});

phase2Router.patch('/traffic-rights/:routeCode', requireAuth, requireRoles('MD', 'SAFETY'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    status: z.enum(['NOT_VERIFIED', 'APPLIED', 'APPROVED', 'DENIED', 'EXPIRED']),
    bilateralAgreementRef: z.string().optional(),
    trafficRightsScope: z.string().optional(),
    weeklyFrequencyLimit: z.number().int().min(0).optional(),
    evidenceRef: z.string().optional(),
    originSlotApproved: z.boolean().optional(),
    destinationSlotApproved: z.boolean().optional(),
    overflightPermitsApproved: z.boolean().optional(),
    landingPermitApproved: z.boolean().optional(),
    expiryDate: z.string().datetime().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid traffic right update payload.', details: parsed.error.flatten() });
    return;
  }

  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.expiryDate) updateData.expiryDate = new Date(parsed.data.expiryDate);
  if (parsed.data.status === 'APPROVED' && parsed.data.evidenceRef) {
    updateData.dataLabel = 'REAL';
  }

  const doc = await TrafficRight.findOneAndUpdate(
    { routeCode: String(req.params.routeCode).toUpperCase() },
    updateData,
    { new: true }
  );
  if (!doc) {
    res.status(404).json({ error: 'Traffic right not found.' });
    return;
  }
  res.json(wrapWithDataLabel(doc, { dataLabel: doc.dataLabel, source: 'traffic-rights-register' }));
});

// =========================================================================
// 3.9 PROCUREMENT, SUPPLIERS, 3-WAY MATCH & INVENTORY
// =========================================================================
phase2Router.get('/procurement/vendors', requireAuth, requireRoles('MD', 'FINANCE', 'ENGINEER', 'STATION_MANAGER'), async (_req, res) => {
  const vendors = await Vendor.find().sort({ vendorCode: 1 }).lean();
  res.json(wrapWithDataLabel(vendors, { dataLabel: 'MANUAL', source: 'approved-vendor-list' }));
});

phase2Router.get('/procurement/inventory', requireAuth, requireRoles('MD', 'FINANCE', 'ENGINEER', 'STATION_MANAGER'), async (_req, res) => {
  const items = await InventoryItem.find().sort({ sku: 1 }).lean();
  const lowStock = items.filter((i) => i.quantityOnHand <= i.reorderPoint);
  res.json(wrapWithDataLabel({ items, lowStock }, { dataLabel: 'ESTIMATED', source: 'inventory-register' }));
});

phase2Router.post(
  '/procurement/purchase-orders',
  requireAuth,
  requireRoles('MD', 'FINANCE', 'ENGINEER', 'STATION_MANAGER'),
  idempotencyMiddleware({ required: true }),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      poNumber: z.string().min(3),
      vendorCode: z.string().min(2),
      description: z.string().min(3),
      quantityOrdered: z.number().int().min(1),
      unitPriceINR: z.number().min(0),
      quoteComparisonNote: z.string().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid purchase order payload.', details: parsed.error.flatten() });
      return;
    }

    const vendor = await Vendor.findOne({ vendorCode: parsed.data.vendorCode.toUpperCase() }).lean();
    if (!vendor || !vendor.approved || vendor.sanctionsScreeningStatus === 'FLAGGED') {
      res.status(403).json({
        error: 'Vendor is not approved or is flagged by sanctions screening. Purchase order blocked.',
      });
      return;
    }

    const totalAmountINR = parsed.data.quantityOrdered * parsed.data.unitPriceINR;
    const requiresMdApproval = totalAmountINR > MD_PO_APPROVAL_THRESHOLD_INR;

    // Non-MD staff cannot auto-approve above spending limit.
    const status = requiresMdApproval && req.user!.role !== 'MD' ? 'PENDING_MD_APPROVAL' : 'APPROVED';
    const po = await PurchaseOrder.create({
      poNumber: parsed.data.poNumber.toUpperCase(),
      vendorCode: vendor.vendorCode,
      vendorName: vendor.name,
      category: vendor.category,
      description: parsed.data.description,
      quantityOrdered: parsed.data.quantityOrdered,
      unitPriceINR: parsed.data.unitPriceINR,
      totalAmountINR,
      quoteComparisonNote: parsed.data.quoteComparisonNote,
      requestedByName: req.user!.fullName,
      requestedByRole: req.user!.role,
      requiresMdApproval,
      status,
      approvedByName: status === 'APPROVED' ? req.user!.fullName : undefined,
      dataLabel: 'MANUAL',
    });

    res.status(201).json(wrapWithDataLabel(po, { dataLabel: 'MANUAL', source: 'procurement-orders' }));
  }
);

phase2Router.post('/procurement/purchase-orders/:poNumber/receive', requireAuth, requireRoles('MD', 'ENGINEER', 'STATION_MANAGER'), async (req: AuthedRequest, res) => {
  const schema = z.object({ quantityReceived: z.number().int().min(0), note: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide quantityReceived.' });
    return;
  }
  const po = await PurchaseOrder.findOne({ poNumber: String(req.params.poNumber).toUpperCase() });
  if (!po) {
    res.status(404).json({ error: 'Purchase order not found.' });
    return;
  }
  if (po.status !== 'APPROVED') {
    res.status(409).json({ error: `Cannot receive goods while PO status is ${po.status}.` });
    return;
  }
  po.goodsReceipt = {
    quantityReceived: parsed.data.quantityReceived,
    receivedAt: new Date(),
    receivedByName: req.user!.fullName,
    note: parsed.data.note,
  };
  po.status = 'GOODS_RECEIVED';
  await po.save();
  res.json(wrapWithDataLabel(po, { dataLabel: 'MANUAL', source: 'procurement-grn' }));
});

phase2Router.post('/procurement/purchase-orders/:poNumber/three-way-match', requireAuth, requireRoles('MD', 'FINANCE'), async (req, res) => {
  const schema = z.object({
    invoiceNumber: z.string().min(2),
    invoicedQuantity: z.number().int().min(0),
    invoicedTotalINR: z.number().min(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid supplier invoice payload.' });
    return;
  }
  const po = await PurchaseOrder.findOne({ poNumber: String(req.params.poNumber).toUpperCase() });
  if (!po) {
    res.status(404).json({ error: 'Purchase order not found.' });
    return;
  }
  if (!po.goodsReceipt) {
    res.status(409).json({ error: 'Cannot run 3-way match before goods receipt (GRN) is recorded.' });
    return;
  }

  po.supplierInvoice = {
    ...parsed.data,
    receivedAt: new Date(),
  };

  const qtyMatches =
    po.quantityOrdered === po.goodsReceipt.quantityReceived &&
    po.goodsReceipt.quantityReceived === parsed.data.invoicedQuantity;
  const amtMatches = Math.abs(po.totalAmountINR - parsed.data.invoicedTotalINR) < 0.01;

  po.threeWayMatchPassed = qtyMatches && amtMatches;
  po.status = po.threeWayMatchPassed ? 'MATCHED_READY_TO_PAY' : 'DISCREPANCY_HOLD';
  po.threeWayMatchNotes = po.threeWayMatchPassed
    ? 'PO, Goods Receipt, and Supplier Invoice match.'
    : `Discrepancy: PO(${po.quantityOrdered} @ INR ${po.totalAmountINR}) vs GRN(${po.goodsReceipt.quantityReceived}) vs INV(${parsed.data.invoicedQuantity} @ INR ${parsed.data.invoicedTotalINR}).`;
  await po.save();

  res.status(po.threeWayMatchPassed ? 200 : 409).json(
    wrapWithDataLabel(po, { dataLabel: 'MANUAL', source: 'procurement-3way-match' })
  );
});
