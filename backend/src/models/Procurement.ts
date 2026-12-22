import mongoose, { Schema, type Document } from 'mongoose';
import { DATA_LABELS, type DataLabel } from './DataSource';

export interface IVendor extends Document {
  vendorCode: string;
  name: string;
  category: 'PARTS' | 'FUEL' | 'CATERING' | 'HOTELS' | 'TAXIS' | 'UNIFORMS' | 'IT' | 'AIRPORT_SERVICES' | 'OFFICE';
  approved: boolean;
  isEmergencySupplier: boolean;
  ownershipDeclarationOnFile: boolean;
  sanctionsScreeningStatus: 'CLEARED' | 'PENDING' | 'FLAGGED';
  insuranceExpiry?: Date;
  licenceExpiry?: Date;
  safetyRecordSummary: string;
  conflictOfInterestDeclared: boolean;
  scorecard: {
    price: number; // 0-100
    quality: number;
    delivery: number;
    safety: number;
    reliability: number;
    complaintRatePct: number;
  };
  dataLabel: DataLabel;
}

const VendorSchema = new Schema<IVendor>(
  {
    vendorCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true },
    category: {
      type: String,
      enum: ['PARTS', 'FUEL', 'CATERING', 'HOTELS', 'TAXIS', 'UNIFORMS', 'IT', 'AIRPORT_SERVICES', 'OFFICE'],
      required: true,
    },
    approved: { type: Boolean, default: false },
    isEmergencySupplier: { type: Boolean, default: false },
    ownershipDeclarationOnFile: { type: Boolean, default: false },
    sanctionsScreeningStatus: { type: String, enum: ['CLEARED', 'PENDING', 'FLAGGED'], default: 'PENDING' },
    insuranceExpiry: { type: Date },
    licenceExpiry: { type: Date },
    safetyRecordSummary: { type: String, default: 'Pending review' },
    conflictOfInterestDeclared: { type: Boolean, default: false },
    scorecard: {
      price: { type: Number, default: 70, min: 0, max: 100 },
      quality: { type: Number, default: 70, min: 0, max: 100 },
      delivery: { type: Number, default: 70, min: 0, max: 100 },
      safety: { type: Number, default: 70, min: 0, max: 100 },
      reliability: { type: Number, default: 70, min: 0, max: 100 },
      complaintRatePct: { type: Number, default: 0, min: 0, max: 100 },
    },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'MANUAL' },
  },
  { timestamps: true }
);

export const Vendor = mongoose.model<IVendor>('Vendor', VendorSchema);

export interface IPurchaseOrder extends Document {
  poNumber: string;
  vendorCode: string;
  vendorName: string;
  category: IVendor['category'];
  description: string;
  quantityOrdered: number;
  unitPriceINR: number;
  totalAmountINR: number;
  budgetCheckPassed: boolean;
  quoteComparisonNote: string;
  requestedByName: string;
  requestedByRole: string;
  requiresMdApproval: boolean;
  status: 'PENDING_MD_APPROVAL' | 'APPROVED' | 'GOODS_RECEIVED' | 'MATCHED_READY_TO_PAY' | 'DISCREPANCY_HOLD' | 'PAID' | 'REJECTED';
  approvedByName?: string;
  goodsReceipt?: {
    quantityReceived: number;
    receivedAt: Date;
    receivedByName: string;
    note?: string;
  };
  supplierInvoice?: {
    invoiceNumber: string;
    invoicedQuantity: number;
    invoicedTotalINR: number;
    receivedAt: Date;
  };
  threeWayMatchPassed?: boolean;
  threeWayMatchNotes?: string;
  dataLabel: DataLabel;
}

const PurchaseOrderSchema = new Schema<IPurchaseOrder>(
  {
    poNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    vendorCode: { type: String, required: true, uppercase: true, trim: true },
    vendorName: { type: String, required: true },
    category: {
      type: String,
      enum: ['PARTS', 'FUEL', 'CATERING', 'HOTELS', 'TAXIS', 'UNIFORMS', 'IT', 'AIRPORT_SERVICES', 'OFFICE'],
      required: true,
    },
    description: { type: String, required: true },
    quantityOrdered: { type: Number, required: true, min: 1 },
    unitPriceINR: { type: Number, required: true, min: 0 },
    totalAmountINR: { type: Number, required: true, min: 0 },
    budgetCheckPassed: { type: Boolean, default: true },
    quoteComparisonNote: { type: String, default: '' },
    requestedByName: { type: String, required: true },
    requestedByRole: { type: String, required: true },
    requiresMdApproval: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['PENDING_MD_APPROVAL', 'APPROVED', 'GOODS_RECEIVED', 'MATCHED_READY_TO_PAY', 'DISCREPANCY_HOLD', 'PAID', 'REJECTED'],
      default: 'PENDING_MD_APPROVAL',
    },
    approvedByName: { type: String },
    goodsReceipt: {
      quantityReceived: Number,
      receivedAt: Date,
      receivedByName: String,
      note: String,
    },
    supplierInvoice: {
      invoiceNumber: String,
      invoicedQuantity: Number,
      invoicedTotalINR: Number,
      receivedAt: Date,
    },
    threeWayMatchPassed: { type: Boolean },
    threeWayMatchNotes: { type: String },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'MANUAL' },
  },
  { timestamps: true }
);

export const PurchaseOrder = mongoose.model<IPurchaseOrder>('PurchaseOrder', PurchaseOrderSchema);

export interface IInventoryItem extends Document {
  sku: string;
  name: string;
  category: string;
  quantityOnHand: number;
  reorderPoint: number;
  leadTimeDays: number;
  criticalSpare: boolean;
  storageCondition: string;
  expiryDate?: Date;
  unitValuationINR: number;
  dataLabel: DataLabel;
}

const InventoryItemSchema = new Schema<IInventoryItem>(
  {
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    quantityOnHand: { type: Number, required: true, min: 0 },
    reorderPoint: { type: Number, required: true, min: 0 },
    leadTimeDays: { type: Number, default: 7, min: 0 },
    criticalSpare: { type: Boolean, default: false },
    storageCondition: { type: String, default: 'Ambient dry store' },
    expiryDate: { type: Date },
    unitValuationINR: { type: Number, default: 0, min: 0 },
    dataLabel: { type: String, enum: DATA_LABELS, default: 'MANUAL' },
  },
  { timestamps: true }
);

export const InventoryItem = mongoose.model<IInventoryItem>('InventoryItem', InventoryItemSchema);
