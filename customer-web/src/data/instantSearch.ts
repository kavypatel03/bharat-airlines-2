import { FARE_FAMILIES, formatAirportIsoDate, type FareClass } from './catalog';

export interface CabinFareQuote {
  cabin: FareClass;
  baseFareINR: number;
  gstRatePct: number;
  taxINR: number;
  totalPriceWithTaxesINR: number;
  seatsAllocated: number;
}

export type CabinFaresMap = Record<FareClass, CabinFareQuote>;

export interface SearchLeg {
  _id: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  departureUtc: string;
  arrivalUtc: string;
  aircraftModel: string;
  seatsAvailable: number;
  baseFareINR: number;
  gstRatePct?: number;
  taxINR: number;
  totalPriceWithTaxesINR: number;
  fareBuckets?: Array<{ code?: string; cabin: FareClass; fareINR: number; seatsAllocated: number }>;
  cabinFares?: CabinFaresMap;
  status?: string;
}

export interface SearchOffer {
  offerId: string;
  kind: 'NONSTOP' | 'CONNECTING';
  stops: number;
  viaHub: string | null;
  layoverMinutes: number;
  elapsedMinutes: number;
  seatsAvailable: number;
  baseFareINR: number;
  taxINR: number;
  totalPriceWithTaxesINR: number;
  cabinFares: CabinFaresMap;
  legs: SearchLeg[];
}

export function resolveLegCabinFares(leg: SearchLeg): CabinFaresMap {
  if (leg.cabinFares?.ECONOMY && leg.cabinFares?.PREMIUM_ECONOMY && leg.cabinFares?.BUSINESS) {
    return leg.cabinFares;
  }
  const make = (cabin: FareClass): CabinFareQuote => {
    const family = FARE_FAMILIES.find((f) => f.key === cabin)!;
    const matching = (leg.fareBuckets ?? []).filter((b) => b.cabin === cabin && b.fareINR > 0);
    const baseFareINR =
      matching.length > 0
        ? Math.min(...matching.map((b) => b.fareINR))
        : Math.round(leg.baseFareINR * family.multiplier);
    const gstRatePct = cabin === 'ECONOMY' ? (leg.gstRatePct ?? family.gstRatePct) : Math.max(leg.gstRatePct ?? 5, family.gstRatePct);
    const taxINR = Math.round((baseFareINR * gstRatePct) / 100);
    return {
      cabin,
      baseFareINR,
      gstRatePct,
      taxINR,
      totalPriceWithTaxesINR: baseFareINR + taxINR,
      seatsAllocated: matching.reduce((s, b) => s + b.seatsAllocated, 0),
    };
  };
  return {
    ECONOMY: make('ECONOMY'),
    PREMIUM_ECONOMY: make('PREMIUM_ECONOMY'),
    BUSINESS: make('BUSINESS'),
  };
}

export function sumCabinFares(a: CabinFaresMap, b: CabinFaresMap): CabinFaresMap {
  const combine = (cabin: FareClass): CabinFareQuote => {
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

export interface ConnectingRouteSummary {
  originIata: string;
  destinationIata: string;
  viaHub: string;
  layoverMinutes: number;
  firstDate: string;
  minTotalINR: number;
  flightNumbers: string;
}

const INDIA_HUBS = new Set(['DEL', 'BOM', 'BLR', 'HYD', 'AMD', 'MAA', 'CCU', 'COK', 'GOI']);
const AIRPORT_COUNTRY: Record<string, string> = {
  DEL: 'IN',
  BOM: 'IN',
  BLR: 'IN',
  HYD: 'IN',
  AMD: 'IN',
  MAA: 'IN',
  CCU: 'IN',
  COK: 'IN',
  GOI: 'IN',
  DXB: 'AE',
  SIN: 'SG',
  LHR: 'GB',
  CDG: 'FR',
  FRA: 'DE',
  SYD: 'AU',
};
const MAX_CONNECT_MIN = 16 * 60;

/**
 * Mirrors real-world ICAO / 6th-Freedom rule on backend:
 * Indian carrier transfers ONLY through Indian hubs — never DEL -> SIN -> BOM or DEL -> LHR -> SIN.
 */
function isLegalHubTransfer(origin: string, hub: string, dest: string): boolean {
  if (!origin || !hub || !dest || origin === dest || origin === hub || dest === hub) return false;
  if (!INDIA_HUBS.has(hub)) return false;
  const oc = AIRPORT_COUNTRY[origin];
  const dc = AIRPORT_COUNTRY[dest];
  if (oc && dc && oc === dc && oc !== 'IN') return false;
  return true;
}

function minConnectMinutes(origin: string, hub: string, dest: string): number {
  return INDIA_HUBS.has(origin) && INDIA_HUBS.has(hub) && INDIA_HUBS.has(dest) ? 45 : 75;
}

function isSellable(f: SearchLeg): boolean {
  return (
    (!f.status || f.status === 'SCHEDULED' || f.status === 'DELAYED') &&
    f.seatsAvailable > 0 &&
    new Date(f.departureUtc).getTime() > Date.now()
  );
}

/**
 * Computes exact nonstop + 1-stop Indian-hub connecting offers instantaneously (<5ms)
 * directly over synced in-memory schedule inventory, mirroring backend rules.
 */
export function buildInstantOffers(
  origin: string,
  destination: string,
  travelDate: string,
  inventory: SearchLeg[],
  cabinClass: FareClass = 'ECONOMY'
): SearchOffer[] {
  const o = origin.trim().toUpperCase();
  const d = destination.trim().toUpperCase();
  if (!o || !d || o === d) return [];

  const sellable = inventory.filter(isSellable);

  const direct = sellable
    .filter((f) => f.originIata === o && f.destinationIata === d && (!travelDate || formatAirportIsoDate(f.departureUtc, f.originIata) === travelDate))
    .map<SearchOffer>((f) => {
      const cabinFares = resolveLegCabinFares(f);
      const q = cabinFares[cabinClass];
      return {
        offerId: f.flightNumber,
        kind: 'NONSTOP',
        stops: 0,
        viaHub: null,
        layoverMinutes: 0,
        elapsedMinutes: Math.max(30, Math.round((new Date(f.arrivalUtc).getTime() - new Date(f.departureUtc).getTime()) / 60_000)),
        seatsAvailable: f.seatsAvailable,
        baseFareINR: q.baseFareINR,
        taxINR: q.taxINR,
        totalPriceWithTaxesINR: q.totalPriceWithTaxesINR,
        cabinFares,
        legs: [f],
      };
    });

  const firstLegs = sellable.filter(
    (f) => f.originIata === o && f.destinationIata !== d && (!travelDate || formatAirportIsoDate(f.departureUtc, f.originIata) === travelDate)
  );
  const secondLegs = sellable.filter((f) => f.destinationIata === d && f.originIata !== o);

  const seen = new Set<string>();
  const connecting: SearchOffer[] = [];
  for (const l1 of firstLegs) {
    for (const l2 of secondLegs) {
      if (l1._id === l2._id || l1.destinationIata !== l2.originIata) continue;
      if (!isLegalHubTransfer(o, l1.destinationIata, d)) continue;
      const gapMin = Math.floor((new Date(l2.departureUtc).getTime() - new Date(l1.arrivalUtc).getTime()) / 60_000);
      const minGap = minConnectMinutes(o, l1.destinationIata, d);
      if (gapMin < minGap || gapMin > MAX_CONNECT_MIN) continue;
      const id = `${l1.flightNumber}-${l2.flightNumber}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const cabinFares = sumCabinFares(resolveLegCabinFares(l1), resolveLegCabinFares(l2));
      const q = cabinFares[cabinClass];
      connecting.push({
        offerId: id,
        kind: 'CONNECTING',
        stops: 1,
        viaHub: l1.destinationIata,
        layoverMinutes: gapMin,
        elapsedMinutes: Math.round((new Date(l2.arrivalUtc).getTime() - new Date(l1.departureUtc).getTime()) / 60_000),
        seatsAvailable: Math.min(l1.seatsAvailable, l2.seatsAvailable),
        baseFareINR: q.baseFareINR,
        taxINR: q.taxINR,
        totalPriceWithTaxesINR: q.totalPriceWithTaxesINR,
        cabinFares,
        legs: [l1, l2],
      });
      if (connecting.length >= 12) break;
    }
    if (connecting.length >= 12) break;
  }

  return [...direct, ...connecting].sort(
    (a, b) => a.stops - b.stops || a.elapsedMinutes - b.elapsedMinutes || a.totalPriceWithTaxesINR - b.totalPriceWithTaxesINR
  );
}

/**
 * Discovers real bookable third-country 1-stop connecting city pairs via Indian hubs (e.g., LHR → SIN via DEL/BOM).
 */
export function buildConnectingRouteSummaries(inventory: SearchLeg[]): ConnectingRouteSummary[] {
  const sellable = inventory.filter(isSellable);
  const directPairs = new Set(sellable.map((f) => `${f.originIata}-${f.destinationIata}`));
  const byKey = new Map<string, ConnectingRouteSummary>();

  for (const l1 of sellable) {
    if (!INDIA_HUBS.has(l1.destinationIata)) continue;
    const hub = l1.destinationIata;
    for (const l2 of sellable) {
      if (l2.originIata !== hub || l2.destinationIata === l1.originIata) continue;
      if (!isLegalHubTransfer(l1.originIata, hub, l2.destinationIata)) continue;
      if (directPairs.has(`${l1.originIata}-${l2.destinationIata}`)) continue;
      const gapMin = Math.floor((new Date(l2.departureUtc).getTime() - new Date(l1.arrivalUtc).getTime()) / 60_000);
      const minGap = minConnectMinutes(l1.originIata, hub, l2.destinationIata);
      if (gapMin < minGap || gapMin > MAX_CONNECT_MIN) continue;
      const key = `${l1.originIata}-${l2.destinationIata}-${hub}`;
      const firstDate = formatAirportIsoDate(l1.departureUtc, l1.originIata);
      const total = l1.totalPriceWithTaxesINR + l2.totalPriceWithTaxesINR;
      const existing = byKey.get(key);
      if (!existing || firstDate < existing.firstDate || total < existing.minTotalINR) {
        byKey.set(key, {
          originIata: l1.originIata,
          destinationIata: l2.destinationIata,
          viaHub: hub,
          layoverMinutes: gapMin,
          firstDate: existing && existing.firstDate < firstDate ? existing.firstDate : firstDate,
          minTotalINR: existing && existing.minTotalINR < total ? existing.minTotalINR : total,
          flightNumbers: `${l1.flightNumber} + ${l2.flightNumber}`,
        });
      }
    }
  }

  return [...byKey.values()].sort((a, b) => a.firstDate.localeCompare(b.firstDate) || a.minTotalINR - b.minTotalINR);
}

/**
 * Builds a map of REAL bookable dates -> lowest fare (direct or 1-stop hub connection)
 * strictly from live Command Center flights (ZERO invented fake dates or prices!).
 */
export function buildAvailableDatesMap(
  origin: string,
  destination: string,
  inventory: SearchLeg[],
  cabinClass: FareClass = 'ECONOMY'
): Record<string, { minFareINR: number; stops: number; viaHub: string | null }> {
  const o = origin.trim().toUpperCase();
  const d = destination.trim().toUpperCase();
  if (!o || !d || o === d) return {};

  const map: Record<string, { minFareINR: number; stops: number; viaHub: string | null }> = {};
  const sellable = inventory.filter(isSellable);
  const candidateDates = new Set<string>();
  for (const f of sellable) {
    if (f.originIata === o) {
      candidateDates.add(formatAirportIsoDate(f.departureUtc, f.originIata));
    }
  }
  for (const date of candidateDates) {
    const offers = buildInstantOffers(o, d, date, sellable, cabinClass);
    if (offers.length > 0) {
      const cheapest = offers.reduce((best, cur) =>
        cur.totalPriceWithTaxesINR < best.totalPriceWithTaxesINR ? cur : best
      );
      map[date] = {
        minFareINR: cheapest.totalPriceWithTaxesINR,
        stops: cheapest.stops,
        viaHub: cheapest.viaHub,
      };
    }
  }
  return map;
}

/**
 * Finds nearest available travel dates (direct or 1-stop) sorted by proximity to targetDate,
 * priced in the user's selected cabin class.
 */
export function findNearestAvailableDates(
  origin: string,
  destination: string,
  inventory: SearchLeg[],
  targetDate?: string,
  limit = 6,
  cabinClass: FareClass = 'ECONOMY'
): Array<{ date: string; minFareINR: number; stops: number; viaHub: string | null }> {
  const map = buildAvailableDatesMap(origin, destination, inventory, cabinClass);
  const entries = Object.entries(map).map(([date, info]) => ({ date, ...info }));
  if (targetDate && targetDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
    const targetMs = new Date(`${targetDate}T00:00:00Z`).getTime();
    entries.sort(
      (a, b) =>
        Math.abs(new Date(`${a.date}T00:00:00Z`).getTime() - targetMs) -
          Math.abs(new Date(`${b.date}T00:00:00Z`).getTime() - targetMs) ||
        a.date.localeCompare(b.date)
    );
  } else {
    entries.sort((a, b) => a.date.localeCompare(b.date));
  }
  return entries.slice(0, limit).sort((a, b) => a.date.localeCompare(b.date));
}
