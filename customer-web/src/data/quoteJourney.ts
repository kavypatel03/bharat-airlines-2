export interface QuotedLeg {
  originIata: string;
  destinationIata: string;
  departureUtc?: string;
  arrivalUtc?: string;
  seatsAvailable: number;
  totalPriceWithTaxesINR: number;
}

export interface JourneyQuote {
  stops: 0 | 1;
  via?: string;
  totalPriceWithTaxesINR: number;
  seatsAvailable: number;
}

const INDIA = new Set(['DEL', 'BOM', 'BLR', 'HYD', 'AMD']);

function mct(inboundOrigin: string, hub: string, outboundDest: string): number {
  const domestic = INDIA.has(inboundOrigin) && INDIA.has(hub) && INDIA.has(outboundDest);
  return domestic ? 45 : 75;
}

/** Cheapest published nonstop, otherwise the cheapest legal 1-stop through the live schedule. */
export function quoteJourney(flights: QuotedLeg[], origin: string, destination: string): JourneyQuote | null {
  const future = flights.filter((f) => !f.departureUtc || new Date(f.departureUtc).getTime() > Date.now());
  const directs = future.filter((f) => f.originIata === origin && f.destinationIata === destination);
  if (directs.length > 0) {
    const best = directs.reduce((a, b) => (a.totalPriceWithTaxesINR <= b.totalPriceWithTaxesINR ? a : b));
    return { stops: 0, totalPriceWithTaxesINR: best.totalPriceWithTaxesINR, seatsAvailable: best.seatsAvailable };
  }

  let best: JourneyQuote | null = null;
  for (const a of future) {
    if (a.originIata !== origin || !a.arrivalUtc) continue;
    for (const b of future) {
      if (b.destinationIata !== destination || a.destinationIata !== b.originIata || !b.departureUtc) continue;
      const gap = Math.round((new Date(b.departureUtc).getTime() - new Date(a.arrivalUtc).getTime()) / 60_000);
      const min = mct(a.originIata, a.destinationIata, b.destinationIata);
      if (gap < min || gap > 16 * 60) continue;
      const total = a.totalPriceWithTaxesINR + b.totalPriceWithTaxesINR;
      const seats = Math.min(a.seatsAvailable, b.seatsAvailable);
      if (!best || total < best.totalPriceWithTaxesINR) {
        best = { stops: 1, via: a.destinationIata, totalPriceWithTaxesINR: total, seatsAvailable: seats };
      }
    }
  }
  return best;
}
