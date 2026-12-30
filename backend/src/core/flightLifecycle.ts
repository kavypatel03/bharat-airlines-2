import { FlightSchedule, type IFlightSchedule } from '../models/Commercial';

export interface AirportCoord {
  iata: string;
  city: string;
  lat: number;
  lon: number;
}

export const AIRPORTS: Record<string, AirportCoord> = {
  DEL: { iata: 'DEL', city: 'New Delhi', lat: 28.5562, lon: 77.1 },
  BOM: { iata: 'BOM', city: 'Mumbai', lat: 19.0896, lon: 72.8656 },
  BLR: { iata: 'BLR', city: 'Bengaluru', lat: 13.1986, lon: 77.7066 },
  MAA: { iata: 'MAA', city: 'Chennai', lat: 12.9941, lon: 80.1709 },
  HYD: { iata: 'HYD', city: 'Hyderabad', lat: 17.2403, lon: 78.4294 },
  CCU: { iata: 'CCU', city: 'Kolkata', lat: 22.6547, lon: 88.4467 },
  DXB: { iata: 'DXB', city: 'Dubai', lat: 25.2532, lon: 55.3657 },
  AUH: { iata: 'AUH', city: 'Abu Dhabi', lat: 24.433, lon: 54.6511 },
  DOH: { iata: 'DOH', city: 'Doha', lat: 25.2731, lon: 51.6081 },
  SIN: { iata: 'SIN', city: 'Singapore', lat: 1.3644, lon: 103.9915 },
  BKK: { iata: 'BKK', city: 'Bangkok', lat: 13.69, lon: 100.7501 },
  LHR: { iata: 'LHR', city: 'London Heathrow', lat: 51.47, lon: -0.4543 },
  CDG: { iata: 'CDG', city: 'Paris CDG', lat: 49.0097, lon: 2.5479 },
  FRA: { iata: 'FRA', city: 'Frankfurt', lat: 50.0379, lon: 8.5622 },
  SYD: { iata: 'SYD', city: 'Sydney', lat: -33.9399, lon: 151.1753 },
  NRT: { iata: 'NRT', city: 'Tokyo Narita', lat: 35.772, lon: 140.3929 },
  JFK: { iata: 'JFK', city: 'New York JFK', lat: 40.6413, lon: -73.7781 },
};

export const MODEL_PHOTOS: Record<string, { path: string; credit: string }> = {
  'A320neo': { path: '/aircraft/a320neo.jpg', credit: 'Wikimedia Commons · CC BY-SA 4.0' },
  'A321': { path: '/aircraft/a320neo.jpg', credit: 'A320neo family photo · Wikimedia Commons · CC BY-SA 4.0' },
  'A321neo': { path: '/aircraft/a320neo.jpg', credit: 'A320neo family photo · Wikimedia Commons · CC BY-SA 4.0' },
  'A350-900': { path: '/aircraft/a350-900.jpg', credit: 'Wikimedia Commons · CC BY-SA 4.0' },
  'B737': { path: '/aircraft/b737.jpg', credit: 'Wikimedia Commons · CC BY-SA 4.0' },
  'B787': { path: '/aircraft/b787.jpg', credit: 'Wikimedia Commons · CC BY-SA 4.0' },
  'B787-9': { path: '/aircraft/b787.jpg', credit: 'Wikimedia Commons · CC BY-SA 4.0' },
  'B777': { path: '/aircraft/b777.jpg', credit: 'Wikimedia Commons · CC BY-SA 4.0' },
  'B777-300ER': { path: '/aircraft/b777.jpg', credit: 'Wikimedia Commons · CC BY-SA 4.0' },
};

export function getPhotoForModel(modelCode: string): { path: string; credit: string } {
  return MODEL_PHOTOS[modelCode] ?? MODEL_PHOTOS['B787-9'];
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Great-circle spherical interpolation between origin and destination.
 * `fraction` is clamped to [0, 1].
 */
export function interpolateGreatCircle(
  origin: { lat: number; lon: number },
  dest: { lat: number; lon: number },
  fraction: number
): { lat: number; lon: number; headingDeg: number; distanceKm: number } {
  const f = Math.max(0, Math.min(1, fraction));
  const lat1 = toRad(origin.lat);
  const lon1 = toRad(origin.lon);
  const lat2 = toRad(dest.lat);
  const lon2 = toRad(dest.lon);

  const dLat = lat2 - lat1;
  const dLon = lon2 - lon1;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const a = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const delta = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  const distanceKm = Math.round(delta * 6371);

  if (delta < 1e-6) {
    return { lat: origin.lat, lon: origin.lon, headingDeg: 0, distanceKm: 0 };
  }

  const sinDelta = Math.sin(delta);
  const A = Math.sin((1 - f) * delta) / sinDelta;
  const B = Math.sin(f * delta) / sinDelta;

  const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2);
  const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2);
  const z = A * Math.sin(lat1) + B * Math.sin(lat2);

  const lat = toDeg(Math.atan2(z, Math.sqrt(x * x + y * y)));
  const lon = toDeg(Math.atan2(y, x));

  // Initial bearing from current point toward destination
  const curLat = toRad(lat);
  const curLon = toRad(lon);
  const bY = Math.sin(lon2 - curLon) * Math.cos(lat2);
  const bX = Math.cos(curLat) * Math.sin(lat2) - Math.sin(curLat) * Math.cos(lat2) * Math.cos(lon2 - curLon);
  const headingDeg = (Math.round(toDeg(Math.atan2(bY, bX))) + 360) % 360;

  return {
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
    headingDeg,
    distanceKm,
  };
}

export type LifecycleStatus =
  | 'SCHEDULED'
  | 'CHECK_IN'
  | 'BOARDING'
  | 'DEPARTED'
  | 'AIRBORNE'
  | 'APPROACH'
  | 'LANDED'
  | 'TURNAROUND'
  | 'ARRIVED';

export function resolveLifecycleStatus(
  flight: Pick<IFlightSchedule, 'departureUtc' | 'arrivalUtc' | 'estimatedDepartureUtc' | 'estimatedArrivalUtc' | 'status'>,
  simTime: Date
): LifecycleStatus | 'CANCELLED' {
  if (flight.status === 'CANCELLED') return 'CANCELLED';

  const etdMs = new Date(flight.estimatedDepartureUtc ?? flight.departureUtc).getTime();
  const etaMs = new Date(flight.estimatedArrivalUtc ?? flight.arrivalUtc).getTime();
  const nowMs = simTime.getTime();
  const durationMs = Math.max(60_000, etaMs - etdMs);

  const min = 60_000;
  if (nowMs < etdMs - 180 * min) return 'SCHEDULED';
  if (nowMs < etdMs - 45 * min) return 'CHECK_IN';
  if (nowMs < etdMs) return 'BOARDING';
  if (nowMs < etdMs + Math.min(15 * min, durationMs * 0.08)) return 'DEPARTED';
  if (nowMs < etaMs - Math.min(25 * min, durationMs * 0.12)) return 'AIRBORNE';
  if (nowMs < etaMs) return 'APPROACH';
  if (nowMs < etaMs + 15 * min) return 'LANDED';
  if (nowMs < etaMs + 60 * min) return 'TURNAROUND';
  return 'ARRIVED';
}

export function computeLivePosition(
  flight: Pick<IFlightSchedule, 'originIata' | 'destinationIata' | 'departureUtc' | 'arrivalUtc' | 'estimatedDepartureUtc' | 'estimatedArrivalUtc' | 'status'>,
  simTime: Date
) {
  const origin = AIRPORTS[flight.originIata] ?? AIRPORTS.DEL;
  const dest = AIRPORTS[flight.destinationIata] ?? AIRPORTS.DXB;
  const etd = new Date(flight.estimatedDepartureUtc ?? flight.departureUtc);
  const eta = new Date(flight.estimatedArrivalUtc ?? flight.arrivalUtc);
  const durationMs = Math.max(60_000, eta.getTime() - etd.getTime());
  const rawFraction = (simTime.getTime() - etd.getTime()) / durationMs;
  const fraction = Math.max(0, Math.min(1, rawFraction));
  const interp = interpolateGreatCircle(origin, dest, fraction);
  const status = resolveLifecycleStatus(flight, simTime);

  const isAirborne = status === 'DEPARTED' || status === 'AIRBORNE' || status === 'APPROACH';
  let altitudeFt = 0;
  let groundSpeedKt = 0;
  if (status === 'DEPARTED') {
    altitudeFt = 18000;
    groundSpeedKt = 340;
  } else if (status === 'AIRBORNE') {
    altitudeFt = 37000;
    groundSpeedKt = 485;
  } else if (status === 'APPROACH') {
    altitudeFt = 9500;
    groundSpeedKt = 240;
  }

  const minutesToLanding = isAirborne ? Math.max(0, Math.round((eta.getTime() - simTime.getTime()) / 60_000)) : 0;

  return {
    status,
    lat: interp.lat,
    lon: interp.lon,
    headingDeg: interp.headingDeg,
    distanceKm: interp.distanceKm,
    progressPct: Math.round(fraction * 100),
    altitudeFt,
    groundSpeedKt,
    etd: etd.toISOString(),
    eta: eta.toISOString(),
    minutesToLanding,
    isAirborne,
  };
}

/**
 * Adds delay minutes to a flight and cascades delay to subsequent flights
 * on the same aircraft registration if turnaround gap (45 min) is breached.
 */
export async function propagateAircraftDelay(input: {
  aircraftRegistration: string;
  flightNumber: string;
  addMinutes: number;
  reason: string;
  minTurnaroundMinutes?: number;
}): Promise<Array<{ flightNumber: string; delayMinutes: number; delayedByFlightNumber?: string }>> {
  const minTurnMs = (input.minTurnaroundMinutes ?? 45) * 60_000;
  const reg = input.aircraftRegistration.toUpperCase();
  const chain = await FlightSchedule.find({
    aircraftRegistration: reg,
    status: { $nin: ['CANCELLED', 'ARRIVED'] },
  }).sort({ departureUtc: 1 });

  const idx = chain.findIndex((f) => f.flightNumber === input.flightNumber.toUpperCase());
  if (idx === -1) return [];

  const updated: Array<{ flightNumber: string; delayMinutes: number; delayedByFlightNumber?: string }> = [];
  const primary = chain[idx];
  const baseDep = new Date(primary.estimatedDepartureUtc ?? primary.departureUtc);
  const baseArr = new Date(primary.estimatedArrivalUtc ?? primary.arrivalUtc);
  primary.delayMinutes = (primary.delayMinutes ?? 0) + input.addMinutes;
  primary.delayReason = input.reason;
  primary.estimatedDepartureUtc = new Date(baseDep.getTime() + input.addMinutes * 60_000);
  primary.estimatedArrivalUtc = new Date(baseArr.getTime() + input.addMinutes * 60_000);
  await primary.save();
  updated.push({ flightNumber: primary.flightNumber, delayMinutes: primary.delayMinutes });

  let prevEtaMs = primary.estimatedArrivalUtc.getTime();
  let prevFlightNo = primary.flightNumber;

  for (let i = idx + 1; i < chain.length; i++) {
    const next = chain[i];
    const nextDep = new Date(next.estimatedDepartureUtc ?? next.departureUtc);
    const nextArr = new Date(next.estimatedArrivalUtc ?? next.arrivalUtc);
    const earliestNextDepMs = prevEtaMs + minTurnMs;

    if (nextDep.getTime() < earliestNextDepMs) {
      const pushMs = earliestNextDepMs - nextDep.getTime();
      const pushMin = Math.ceil(pushMs / 60_000);
      next.delayMinutes = (next.delayMinutes ?? 0) + pushMin;
      next.delayReason = `Late inbound aircraft ${prevFlightNo} (${input.reason})`;
      next.delayedByFlightNumber = prevFlightNo;
      next.estimatedDepartureUtc = new Date(nextDep.getTime() + pushMin * 60_000);
      next.estimatedArrivalUtc = new Date(nextArr.getTime() + pushMin * 60_000);
      await next.save();
      updated.push({
        flightNumber: next.flightNumber,
        delayMinutes: next.delayMinutes,
        delayedByFlightNumber: prevFlightNo,
      });
      prevEtaMs = next.estimatedArrivalUtc.getTime();
      prevFlightNo = next.flightNumber;
    } else {
      break;
    }
  }

  return updated;
}
