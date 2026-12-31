import { describe, expect, it } from 'vitest';
import { connectionLayoverMinutes, type ScheduleLeg } from '../core/connectionSearch';

function leg(
  originIata: string,
  destinationIata: string,
  departureUtc: string,
  arrivalUtc: string
): ScheduleLeg {
  return {
    _id: `${originIata}-${destinationIata}`,
    flightNumber: 'BH100',
    originIata,
    destinationIata,
    departureUtc,
    arrivalUtc,
    aircraftModel: 'A320neo',
    seatsAvailable: 100,
    baseFareINR: 10000,
    gstRatePct: 5,
    status: 'SCHEDULED',
  };
}

describe('connectionLayoverMinutes', () => {
  it('accepts a domestic hub transfer at the minimum connection time', () => {
    const inbound = leg('BOM', 'DEL', '2027-01-01T07:00:00.000Z', '2027-01-01T09:00:00.000Z');
    const outbound = leg('DEL', 'BLR', '2027-01-01T09:45:00.000Z', '2027-01-01T12:00:00.000Z');

    expect(connectionLayoverMinutes(inbound, outbound)).toBe(45);
  });

  it('requires a longer transfer when any leg is international', () => {
    const inbound = leg('DXB', 'DEL', '2027-01-01T06:00:00.000Z', '2027-01-01T09:00:00.000Z');
    const tooShort = leg('DEL', 'SIN', '2027-01-01T10:14:00.000Z', '2027-01-01T16:00:00.000Z');
    const valid = leg('DEL', 'SIN', '2027-01-01T10:15:00.000Z', '2027-01-01T16:00:00.000Z');

    expect(connectionLayoverMinutes(inbound, tooShort)).toBeNull();
    expect(connectionLayoverMinutes(inbound, valid)).toBe(75);
  });

  it('rejects disconnected, overnight-length, and backwards connections', () => {
    const inbound = leg('DXB', 'DEL', '2027-01-01T06:00:00.000Z', '2027-01-01T09:00:00.000Z');

    expect(
      connectionLayoverMinutes(inbound, leg('BOM', 'SIN', '2027-01-01T10:00:00.000Z', '2027-01-01T16:00:00.000Z'))
    ).toBeNull();
    expect(
      connectionLayoverMinutes(inbound, leg('DEL', 'SIN', '2027-01-02T02:00:00.000Z', '2027-01-02T10:00:00.000Z'))
    ).toBeNull();
    expect(
      connectionLayoverMinutes(inbound, leg('DEL', 'SIN', '2027-01-01T08:00:00.000Z', '2027-01-01T14:00:00.000Z'))
    ).toBeNull();
  });

  it('blocks illegal foreign-hub cabotage such as DEL -> SIN -> BOM and DEL -> LHR -> SIN', () => {
    const delToSin = leg('DEL', 'SIN', '2027-01-03T06:00:00.000Z', '2027-01-03T11:30:00.000Z');
    const sinToBom = leg('SIN', 'BOM', '2027-01-03T13:30:00.000Z', '2027-01-03T19:00:00.000Z');
    expect(connectionLayoverMinutes(delToSin, sinToBom)).toBeNull();

    const delToLhr = leg('DEL', 'LHR', '2027-01-03T06:00:00.000Z', '2027-01-03T15:00:00.000Z');
    const lhrToSin = leg('LHR', 'SIN', '2027-01-03T18:00:00.000Z', '2027-01-04T06:00:00.000Z');
    expect(connectionLayoverMinutes(delToLhr, lhrToSin)).toBeNull();
  });

  it('allows valid 6th-freedom international connections through Indian hubs (LHR -> DEL -> SIN)', () => {
    const lhrToDel = leg('LHR', 'DEL', '2027-01-03T02:00:00.000Z', '2027-01-03T10:00:00.000Z');
    const delToSin = leg('DEL', 'SIN', '2027-01-03T12:00:00.000Z', '2027-01-03T17:30:00.000Z');
    expect(connectionLayoverMinutes(lhrToDel, delToSin)).toBe(120);
  });
});
