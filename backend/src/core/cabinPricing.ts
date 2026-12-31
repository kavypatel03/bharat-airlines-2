import type { IFareBucket } from '../models/Commercial';

export type CabinClass = 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS';

export const CABIN_CLASSES: readonly CabinClass[] = ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS'] as const;

export const CABIN_MULTIPLIERS: Record<CabinClass, number> = {
  ECONOMY: 1.0,
  PREMIUM_ECONOMY: 1.95,
  BUSINESS: 3.4,
};

export interface CabinFareQuote {
  cabin: CabinClass;
  baseFareINR: number;
  gstRatePct: number;
  taxINR: number;
  totalPriceWithTaxesINR: number;
  seatsAllocated: number;
}

export type CabinFaresMap = Record<CabinClass, CabinFareQuote>;

/**
 * Real Indian aviation GST rules:
 * Economy = flight.gstRatePct (typically 5%).
 * Premium Economy & Business = 12% (or higher if explicitly configured).
 */
export function cabinGstRatePct(cabin: CabinClass, economyGstRatePct = 5): number {
  if (cabin === 'ECONOMY') return economyGstRatePct;
  return Math.max(economyGstRatePct, 12);
}

/**
 * Builds authoritative cabin fare buckets for any scheduled flight.
 * Allows MD overrides for Premium Economy and Business base fares.
 */
export function buildCabinFareBuckets(
  baseFareINR: number,
  seatsTotal: number,
  overrides?: {
    premiumEconomyFareINR?: number;
    businessFareINR?: number;
  }
): IFareBucket[] {
  const bizSeats = Math.max(4, Math.round(seatsTotal * 0.1));
  const peSeats = Math.max(6, Math.round(seatsTotal * 0.15));
  const ecoSeats = Math.max(10, seatsTotal - bizSeats - peSeats);
  const saverSeats = Math.round(ecoSeats * 0.35);
  const classicSeats = Math.round(ecoSeats * 0.4);
  const flexSeats = Math.max(1, ecoSeats - saverSeats - classicSeats);

  const ecoBase = Math.max(500, Math.round(baseFareINR));
  const peBase =
    typeof overrides?.premiumEconomyFareINR === 'number' && overrides.premiumEconomyFareINR > 0
      ? Math.round(overrides.premiumEconomyFareINR)
      : Math.round(ecoBase * CABIN_MULTIPLIERS.PREMIUM_ECONOMY);
  const bizBase =
    typeof overrides?.businessFareINR === 'number' && overrides.businessFareINR > 0
      ? Math.round(overrides.businessFareINR)
      : Math.round(ecoBase * CABIN_MULTIPLIERS.BUSINESS);

  return [
    { code: 'ECO_SAVER', cabin: 'ECONOMY', fareINR: ecoBase, seatsAllocated: saverSeats },
    { code: 'ECO_CLASSIC', cabin: 'ECONOMY', fareINR: Math.round(ecoBase * 1.18), seatsAllocated: classicSeats },
    { code: 'ECO_FLEX', cabin: 'ECONOMY', fareINR: Math.round(ecoBase * 1.38), seatsAllocated: flexSeats },
    { code: 'PREM_ECO', cabin: 'PREMIUM_ECONOMY', fareINR: peBase, seatsAllocated: peSeats },
    { code: 'BUSINESS', cabin: 'BUSINESS', fareINR: bizBase, seatsAllocated: bizSeats },
  ];
}

export function resolveCabinFare(
  flight: {
    baseFareINR: number;
    gstRatePct?: number;
    seatsTotal?: number;
    fareBuckets?: Array<{ code?: string; cabin: CabinClass; fareINR: number; seatsAllocated: number }>;
  },
  cabin: CabinClass
): CabinFareQuote {
  const matching = (flight.fareBuckets ?? []).filter((b) => b.cabin === cabin && b.fareINR > 0);
  const baseFareINR =
    matching.length > 0
      ? Math.min(...matching.map((b) => b.fareINR))
      : Math.round(flight.baseFareINR * CABIN_MULTIPLIERS[cabin]);

  const gstRatePct = cabinGstRatePct(cabin, flight.gstRatePct ?? 5);
  const taxINR = Math.round((baseFareINR * gstRatePct) / 100);
  const totalSeats = flight.seatsTotal ?? 180;
  const fallbackAlloc =
    cabin === 'BUSINESS'
      ? Math.max(4, Math.round(totalSeats * 0.1))
      : cabin === 'PREMIUM_ECONOMY'
        ? Math.max(6, Math.round(totalSeats * 0.15))
        : Math.max(10, totalSeats - Math.max(4, Math.round(totalSeats * 0.1)) - Math.max(6, Math.round(totalSeats * 0.15)));
  const seatsAllocated = matching.length > 0 ? matching.reduce((s, b) => s + b.seatsAllocated, 0) : fallbackAlloc;

  return {
    cabin,
    baseFareINR,
    gstRatePct,
    taxINR,
    totalPriceWithTaxesINR: baseFareINR + taxINR,
    seatsAllocated,
  };
}

export function buildCabinFaresMap(flight: {
  baseFareINR: number;
  gstRatePct?: number;
  seatsTotal?: number;
  fareBuckets?: Array<{ code?: string; cabin: CabinClass; fareINR: number; seatsAllocated: number }>;
}): CabinFaresMap {
  return {
    ECONOMY: resolveCabinFare(flight, 'ECONOMY'),
    PREMIUM_ECONOMY: resolveCabinFare(flight, 'PREMIUM_ECONOMY'),
    BUSINESS: resolveCabinFare(flight, 'BUSINESS'),
  };
}

export function sumCabinFaresMaps(a: CabinFaresMap, b: CabinFaresMap): CabinFaresMap {
  const combine = (cabin: CabinClass): CabinFareQuote => {
    const qa = a[cabin];
    const qb = b[cabin];
    const baseFareINR = qa.baseFareINR + qb.baseFareINR;
    const taxINR = qa.taxINR + qb.taxINR;
    return {
      cabin,
      baseFareINR,
      gstRatePct: qa.gstRatePct,
      taxINR,
      totalPriceWithTaxesINR: baseFareINR + taxINR,
      seatsAllocated: Math.min(qa.seatsAllocated, qb.seatsAllocated),
    };
  };
  return {
    ECONOMY: combine('ECONOMY'),
    PREMIUM_ECONOMY: combine('PREMIUM_ECONOMY'),
    BUSINESS: combine('BUSINESS'),
  };
}

export function normalizeCabinParam(raw: unknown): CabinClass {
  const v = typeof raw === 'string' ? raw.toUpperCase().trim() : '';
  if (v === 'PREMIUM_ECONOMY' || v === 'BUSINESS') return v;
  return 'ECONOMY';
}
