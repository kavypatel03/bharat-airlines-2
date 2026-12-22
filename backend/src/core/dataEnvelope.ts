import type { DataLabel } from '../models/DataSource';

export interface DataEnvelope<T> {
  data: T;
  meta: {
    dataLabel: DataLabel;
    source: string;
    asOfRealTime: string;
    simTime?: string;
    stale: boolean;
    realPublicationDate?: string;
  };
}

export function wrapWithDataLabel<T>(
  data: T,
  options: {
    dataLabel: DataLabel;
    source: string;
    simTime?: Date | string;
    stale?: boolean;
    realPublicationDate?: Date | string;
  }
): DataEnvelope<T> {
  return {
    data,
    meta: {
      dataLabel: options.dataLabel,
      source: options.source,
      asOfRealTime: new Date().toISOString(),
      simTime: options.simTime ? new Date(options.simTime).toISOString() : undefined,
      stale: options.stale ?? false,
      realPublicationDate: options.realPublicationDate
        ? new Date(options.realPublicationDate).toISOString()
        : undefined,
    },
  };
}
