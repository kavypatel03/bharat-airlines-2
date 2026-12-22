import { FlightSchedule } from '../models/Commercial';

export async function seedPhase4Data(): Promise<void> {
  const depOut = new Date(Date.now() + 7 * 86_400_000);
  const arrOut = new Date(depOut.getTime() + 4 * 3_600_000);
  const depRet = new Date(Date.now() + 14 * 86_400_000);
  const arrRet = new Date(depRet.getTime() + 4 * 3_600_000);

  await FlightSchedule.updateOne(
    { flightNumber: 'BH402', originIata: 'DEL', destinationIata: 'DXB' },
    {
      $setOnInsert: {
        flightNumber: 'BH402',
        originIata: 'DEL',
        destinationIata: 'DXB',
        departureUtc: depOut,
        arrivalUtc: arrOut,
        aircraftRegistration: 'VT-BHA',
        aircraftModel: 'A320neo',
        seatsTotal: 180,
        seatsAvailable: 180,
        baseFareINR: 10000,
        gstRatePct: 5,
        status: 'SCHEDULED',
        dataLabel: 'SIMULATED',
      },
    },
    { upsert: true }
  );

  // Ensure BH403 arrives ~3 hours before BH510 departs so DXB -> DEL -> SIN connects validly!
  const depRet = new Date(Date.now() + 8 * 86_400_000);
  const arrRet = new Date(depRet.getTime() + 4 * 3_600_000);
  const depSin = new Date(arrRet.getTime() + 3.5 * 3_600_000);
  const arrSin = new Date(depSin.getTime() + 5.5 * 3_600_000);

  await FlightSchedule.updateOne(
    { flightNumber: 'BH403', originIata: 'DXB', destinationIata: 'DEL' },
    {
      $setOnInsert: {
        flightNumber: 'BH403',
        originIata: 'DXB',
        destinationIata: 'DEL',
        departureUtc: depRet,
        arrivalUtc: arrRet,
        aircraftRegistration: 'VT-BHA',
        aircraftModel: 'A320neo',
        seatsTotal: 180,
        seatsAvailable: 180,
        baseFareINR: 10500,
        gstRatePct: 5,
        status: 'SCHEDULED',
        dataLabel: 'SIMULATED',
      },
    },
    { upsert: true }
  );

  await FlightSchedule.updateOne(
    { flightNumber: 'BH510', originIata: 'DEL', destinationIata: 'SIN' },
    {
      $setOnInsert: {
        flightNumber: 'BH510',
        originIata: 'DEL',
        destinationIata: 'SIN',
        departureUtc: depSin,
        arrivalUtc: arrSin,
        aircraftRegistration: 'VT-BHB',
        aircraftModel: 'A350-900',
        seatsTotal: 280,
        seatsAvailable: 280,
        baseFareINR: 18500,
        gstRatePct: 5,
        status: 'SCHEDULED',
        dataLabel: 'SIMULATED',
      },
    },
    { upsert: true }
  );
}
