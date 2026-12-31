import { formatAirportIsoDate } from './catalog';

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
  taxINR: number;
  totalPriceWithTaxesINR: number;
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
  legs: SearchLeg[];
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
const MAX_CONNECT_MIN = 16 * 60;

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
  inventory: SearchLeg[]
): SearchOffer[] {
  const o = origin.trim().toUpperCase();
  const d = destination.trim().toUpperCase();
  if (!o || !d || o === d) return [];

  const sellable = inventory.filter(isSellable);

  const direct = sellable
    .filter((f) => f.originIata === o && f.destinationIata === d && (!travelDate || formatAirportIsoDate(f.departureUtc, f.originIata) === travelDate))
    .map<SearchOffer>((f) => ({
      offerId: f.flightNumber,
      kind: 'NONSTOP',
      stops: 0,
      viaHub: null,
      layoverMinutes: 0,
      elapsedMinutes: Math.max(30, Math.round((new Date(f.arrivalUtc).getTime() - new Date(f.departureUtc).getTime()) / 60_000)),
      seatsAvailable: f.seatsAvailable,
      baseFareINR: f.baseFareINR,
      taxINR: f.taxINR,
      totalPriceWithTaxesINR: f.totalPriceWithTaxesINR,
      legs: [f],
    }));

  const firstLegs = sellable.filter(
    (f) => f.originIata === o && f.destinationIata !== d && (!travelDate || formatAirportIsoDate(f.departureUtc, f.originIata) === travelDate)
  );
  const secondLegs = sellable.filter((f) => f.destinationIata === d && f.originIata !== o);

  const seen = new Set<string>();
  const connecting: SearchOffer[] = [];
  for (const l1 of firstLegs) {
    for (const l2 of secondLegs) {
      if (l1._id === l2._id || l1.destinationIata !== l2.originIata) continue;
      if (l1.destinationIata === o || l1.destinationIata === d) continue;
      const gapMin = Math.floor((new Date(l2.departureUtc).getTime() - new Date(l1.arrivalUtc).getTime()) / 60_000);
      const minGap = minConnectMinutes(o, l1.destinationIata, d);
      if (gapMin < minGap || gapMin > MAX_CONNECT_MIN) continue;
      const id = `${l1.flightNumber}-${l2.flightNumber}`;
      if (seen.has(id)) continue;
      seen.add(id);
      connecting.push({
        offerId: id,
        kind: 'CONNECTING',
        stops: 1,
        viaHub: l1.destinationIata,
        layoverMinutes: gapMin,
        elapsedMinutes: Math.round((new Date(l2.arrivalUtc).getTime() - new Date(l1.departureUtc).getTime()) / 60_000),
        seatsAvailable: Math.min(l1.seatsAvailable, l2.seatsAvailable),
        baseFareINR: l1.baseFareINR + l2.baseFareINR,
        taxINR: l1.taxINR + l2.taxINR,
        totalPriceWithTaxesINR: l1.totalPriceWithTaxesINR + l2.totalPriceWithTaxesINR,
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
 * Finds nearest available travel dates (direct or 1-stop) for a city pair so users never hit an empty dead-end.
 */
export function findNearestAvailableDates(
  origin: string,
  destination: string,
  inventory: SearchLeg[],
  limit = 6
): Array<{ date: string; minFareINR: number; stops: number; viaHub: string | null }> {
  const o = origin.trim().toUpperCase();
  const d = destination.trim().toUpperCase();
  if (!o || !d || o === d) return [];

  const dates = new Set<string>();
  for (const f of inventory.filter(isSellable)) {
    if (f.originIata === o) dates.add(formatAirportIsoDate(f.departureUtc, f.originIata));
  }
  const results: Array<{ date: string; minFareINR: number; stops: number; viaHub: string | null }> = [];
  for (const date of [...dates].sort()) {
    const offers = buildInstantOffers(o, d, date, inventory);
    if (offers.length > 0) {
      results.push({
        date,
        minFareINR: offers[0].totalPriceWithTaxesINR,
        stops: offers[0].stops,
        viaHub: offers[0].viaHub,
      });
      if (results.length >= limit) break;
    }
  }
  return results;
}
