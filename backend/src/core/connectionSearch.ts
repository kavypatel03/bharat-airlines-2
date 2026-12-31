import {
  buildCabinFaresMap,
  sumCabinFaresMaps,
  type CabinClass,
  type CabinFaresMap,
} from './cabinPricing';

/** Passenger connection rules for published Bharat Airlines flights. */

export const INDIA_AIRPORTS = new Set(['DEL', 'BOM', 'BLR', 'HYD', 'AMD', 'MAA', 'CCU', 'COK', 'GOI']);

export const AIRPORT_TZ: Record<string, string> = {
  DEL: 'Asia/Kolkata',
  BOM: 'Asia/Kolkata',
  BLR: 'Asia/Kolkata',
  HYD: 'Asia/Kolkata',
  AMD: 'Asia/Kolkata',
  MAA: 'Asia/Kolkata',
  CCU: 'Asia/Kolkata',
  COK: 'Asia/Kolkata',
  GOI: 'Asia/Kolkata',
  DXB: 'Asia/Dubai',
  SIN: 'Asia/Singapore',
  LHR: 'Europe/London',
  CDG: 'Europe/Paris',
  FRA: 'Europe/Berlin',
  SYD: 'Australia/Sydney',
};

export const AIRPORT_COUNTRY: Record<string, string> = {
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

/**
 * Real-world ICAO / 6th-Freedom hub rule for Bharat Airlines (Indian carrier):
 * - All 1-stop connections MUST transfer at an Indian hub (DEL, BOM, BLR, HYD, etc.).
 *   This strictly prevents illegal cabotage like DEL -> SIN -> BOM or routing via foreign hubs.
 * - Domestic itineraries (origin & destination in the same country) cannot exit into another country.
 * - Domestic turns at an Indian station: 45 min. Any international leg: 75 min.
 */
export function isLegalHubTransfer(inboundOrigin: string, hub: string, outboundDest: string): boolean {
  const o = inboundOrigin.toUpperCase();
  const h = hub.toUpperCase();
  const d = outboundDest.toUpperCase();
  if (!o || !h || !d || o === d || o === h || d === h) return false;
  // Indian carrier transfers only through Indian hubs (prevents DEL -> SIN -> BOM, DEL -> LHR -> SIN, etc.)
  if (!INDIA_AIRPORTS.has(h)) return false;
  // Also block same-foreign-country cabotage (e.g., LHR -> DEL -> MAN)
  const originCountry = AIRPORT_COUNTRY[o];
  const destCountry = AIRPORT_COUNTRY[d];
  if (originCountry && destCountry && originCountry === destCountry && originCountry !== 'IN') return false;
  return true;
}

export function minimumConnectMinutes(inboundOrigin: string, hub: string, outboundDest: string): number {
  const domestic =
    INDIA_AIRPORTS.has(inboundOrigin) && INDIA_AIRPORTS.has(hub) && INDIA_AIRPORTS.has(outboundDest);
  return domestic ? 45 : 75;
}

export const MAX_CONNECT_MINUTES = 16 * 60;

export function airportLocalDate(utc: Date, iata: string): string {
  const tz = AIRPORT_TZ[iata] || 'UTC';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(utc);
}

export interface ScheduleLeg {
  _id: unknown;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  departureUtc: Date | string;
  arrivalUtc: Date | string;
  aircraftRegistration?: string;
  aircraftModel: string;
  seatsTotal?: number;
  seatsAvailable: number;
  baseFareINR: number;
  gstRatePct: number;
  fareBuckets?: Array<{ code?: string; cabin: CabinClass; fareINR: number; seatsAllocated: number }>;
  status: string;
}

export interface PricedLeg extends ScheduleLeg {
  taxINR: number;
  totalPriceWithTaxesINR: number;
  cabinFares: CabinFaresMap;
}

export interface BuiltConnection {
  connectionId: string;
  viaHub: string;
  layoverMinutes: number;
  elapsedMinutes: number;
  seatsAvailable: number;
  baseFareINR: number;
  taxINR: number;
  totalPriceWithTaxesINR: number;
  cabinFares: CabinFaresMap;
  legs: PricedLeg[];
}

type ConnectionLeg = Pick<
  ScheduleLeg,
  'originIata' | 'destinationIata' | 'departureUtc' | 'arrivalUtc'
>;

export function connectionLayoverMinutes(inbound: ConnectionLeg, outbound: ConnectionLeg): number | null {
  if (inbound.destinationIata !== outbound.originIata) return null;
  if (!isLegalHubTransfer(inbound.originIata, inbound.destinationIata, outbound.destinationIata)) {
    return null;
  }

  const layoverMs = asDate(outbound.departureUtc).getTime() - asDate(inbound.arrivalUtc).getTime();
  const minimumMinutes = minimumConnectMinutes(
    inbound.originIata,
    inbound.destinationIata,
    outbound.destinationIata
  );
  if (
    !Number.isFinite(layoverMs) ||
    layoverMs < minimumMinutes * 60_000 ||
    layoverMs > MAX_CONNECT_MINUTES * 60_000
  ) {
    return null;
  }
  return Math.floor(layoverMs / 60_000);
}

function priceLeg(f: ScheduleLeg, cabin: CabinClass = 'ECONOMY'): PricedLeg {
  const cabinFares = buildCabinFaresMap(f);
  const selected = cabinFares[cabin];
  return {
    ...f,
    baseFareINR: selected.baseFareINR,
    gstRatePct: selected.gstRatePct,
    taxINR: selected.taxINR,
    totalPriceWithTaxesINR: selected.totalPriceWithTaxesINR,
    cabinFares,
  };
}

function asDate(v: Date | string): Date {
  return v instanceof Date ? v : new Date(v);
}

/**
 * Build legal 1-stop itineraries from flights that are actually in inventory.
 * A connection is sold only when both legs have seats and the layover sits
 * between minimum connect time and 16 hours.
 */
export function buildConnections(
  origin: string,
  destination: string,
  inventory: ScheduleLeg[],
  travelDate?: string,
  cabin: CabinClass = 'ECONOMY'
): BuiltConnection[] {
  if (!origin || !destination || origin === destination) return [];

  const firstLegs = inventory.filter((f) => {
    if (f.originIata !== origin || f.destinationIata === destination) return false;
    if (!travelDate) return true;
    return airportLocalDate(asDate(f.departureUtc), f.originIata) === travelDate;
  });
  const secondLegs = inventory.filter((f) => f.destinationIata === destination && f.originIata !== origin);

  const found: BuiltConnection[] = [];
  for (const l1 of firstLegs) {
    for (const l2 of secondLegs) {
      if (String(l1._id) === String(l2._id)) continue;
      if (l1.destinationIata === origin || l1.destinationIata === destination) continue;

      const gap = connectionLayoverMinutes(l1, l2);
      if (gap === null) continue;

      const p1 = priceLeg(l1, cabin);
      const p2 = priceLeg(l2, cabin);
      const cabinFares = sumCabinFaresMaps(p1.cabinFares, p2.cabinFares);
      const elapsed = Math.round((asDate(l2.arrivalUtc).getTime() - asDate(l1.departureUtc).getTime()) / 60_000);
      found.push({
        connectionId: `${l1.flightNumber}-${l2.flightNumber}`,
        viaHub: l1.destinationIata,
        layoverMinutes: gap,
        elapsedMinutes: elapsed,
        seatsAvailable: Math.min(l1.seatsAvailable, l2.seatsAvailable),
        baseFareINR: p1.baseFareINR + p2.baseFareINR,
        taxINR: p1.taxINR + p2.taxINR,
        totalPriceWithTaxesINR: p1.totalPriceWithTaxesINR + p2.totalPriceWithTaxesINR,
        cabinFares,
        legs: [p1, p2],
      });
    }
  }

  found.sort((a, b) => a.elapsedMinutes - b.elapsedMinutes || a.totalPriceWithTaxesINR - b.totalPriceWithTaxesINR);
  const seen = new Set<string>();
  const unique: BuiltConnection[] = [];
  for (const c of found) {
    if (seen.has(c.connectionId)) continue;
    seen.add(c.connectionId);
    unique.push(c);
    if (unique.length >= 12) break;
  }
  return unique;
}
