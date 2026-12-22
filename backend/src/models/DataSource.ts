import mongoose, { Schema, type Document } from 'mongoose';

export const DATA_LABELS = ['REAL', 'SIMULATED', 'ESTIMATED', 'MANUAL', 'UNVERIFIED'] as const;
export type DataLabel = (typeof DATA_LABELS)[number];

export interface IDataSource extends Document {
  sourceKey: string;
  sourceName: string;
  owner: string;
  urlOrDocumentRef: string;
  licenceAndTerms: string;
  commercialUseAllowed: boolean;
  automatedAccessAllowed: boolean;
  updateFrequency: string;
  fieldsUsed: string[];
  dataLabel: DataLabel;
  lastSuccessfulUpdate?: Date;
  realPublicationDate?: Date;
  qualityScore: number; // 0-100
  fallbackMethod: string;
  active: boolean;
}

const DataSourceSchema = new Schema<IDataSource>(
  {
    sourceKey: { type: String, required: true, unique: true, uppercase: true, trim: true },
    sourceName: { type: String, required: true, trim: true },
    owner: { type: String, required: true, trim: true },
    urlOrDocumentRef: { type: String, required: true, trim: true },
    licenceAndTerms: { type: String, required: true },
    commercialUseAllowed: { type: Boolean, default: false },
    automatedAccessAllowed: { type: Boolean, default: false },
    updateFrequency: { type: String, required: true },
    fieldsUsed: { type: [String], default: [] },
    dataLabel: { type: String, enum: DATA_LABELS, required: true, default: 'UNVERIFIED' },
    lastSuccessfulUpdate: { type: Date },
    realPublicationDate: { type: Date },
    qualityScore: { type: Number, min: 0, max: 100, default: 50 },
    fallbackMethod: { type: String, required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const DataSource = mongoose.model<IDataSource>('DataSource', DataSourceSchema);
