import { FlightSchedule } from '../models/Commercial';

type Status = 'SCHEDULED' | 'BOARDING' | 'DEPARTED' | 'ARRIVED' | 'DELAYED' | 'CANCELLED';

interface Row {
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  day: number;
  depH: number;
  depM: number;
  durationMin: number;
  tail: string;
  model: string;
  seats: number;
  fare: number;
  status?: Status;
  hoursFromNow?: number;
}

function utcBank(dayOffset: number, hour: number, minute: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dayOffset, hour, minute, 0));
}

/** Same-day Asia bank. Inbounds are down before 06:40Z. Outbounds leave from 08:35Z. */
function asiaBank(day: number): Row[] {
  const tag = String(day).padStart(2, '0');
  return [
    { flightNumber: `B2${tag}01`, originIata: 'DXB', destinationIata: 'BOM', day, depH: 2, depM: 15, durationMin: 200, tail: 'VT-BHD', model: 'A320neo', seats: 180, fare: 9800 },
    { flightNumber: `B2${tag}02`, originIata: 'SIN', destinationIata: 'DEL', day, depH: 0, depM: 20, durationMin: 330, tail: 'VT-BHE', model: 'A350-900', seats: 300, fare: 17800 },
    { flightNumber: `B2${tag}03`, originIata: 'SIN', destinationIata: 'BOM', day, depH: 0, depM: 35, durationMin: 320, tail: 'VT-BHF', model: 'B787-9', seats: 290, fare: 17200 },
    { flightNumber: `B2${tag}04`, originIata: 'BOM', destinationIata: 'DEL', day, depH: 4, depM: 10, durationMin: 130, tail: 'VT-BHG', model: 'A320neo', seats: 180, fare: 5400 },
    { flightNumber: `B2${tag}05`, originIata: 'BLR', destinationIata: 'DEL', day, depH: 3, depM: 40, durationMin: 155, tail: 'VT-BHH', model: 'A320neo', seats: 180, fare: 6100 },
    { flightNumber: `B2${tag}06`, originIata: 'HYD', destinationIata: 'DEL', day, depH: 4, depM: 0, durationMin: 135, tail: 'VT-BHI', model: 'A320neo', seats: 180, fare: 5800 },
    { flightNumber: `B2${tag}07`, originIata: 'AMD', destinationIata: 'DEL', day, depH: 4, depM: 5, durationMin: 105, tail: 'VT-BHJ', model: 'A320neo', seats: 180, fare: 4200 },
    { flightNumber: `B2${tag}11`, originIata: 'DEL', destinationIata: 'LHR', day, depH: 9, depM: 20, durationMin: 560, tail: 'VT-BHK', model: 'B787-9', seats: 290, fare: 34200 },
    { flightNumber: `B2${tag}12`, originIata: 'DEL', destinationIata: 'FRA', day, depH: 9, depM: 5, durationMin: 510, tail: 'VT-BHL', model: 'B787-9', seats: 290, fare: 31800 },
    { flightNumber: `B2${tag}13`, originIata: 'DEL', destinationIata: 'SYD', day, depH: 10, depM: 5, durationMin: 760, tail: 'VT-BHM', model: 'A350-900', seats: 300, fare: 46800 },
    { flightNumber: `B2${tag}14`, originIata: 'DEL', destinationIata: 'BOM', day, depH: 11, depM: 0, durationMin: 130, tail: 'VT-BHN', model: 'A320neo', seats: 180, fare: 5600 },
    { flightNumber: `B2${tag}15`, originIata: 'DEL', destinationIata: 'BLR', day, depH: 10, depM: 35, durationMin: 160, tail: 'VT-BHO', model: 'A320neo', seats: 180, fare: 6400 },
    { flightNumber: `B2${tag}16`, originIata: 'DEL', destinationIata: 'HYD', day, depH: 10, depM: 15, durationMin: 140, tail: 'VT-BHP', model: 'A320neo', seats: 180, fare: 5900 },
    { flightNumber: `B2${tag}17`, originIata: 'DEL', destinationIata: 'AMD', day, depH: 9, depM: 50, durationMin: 110, tail: 'VT-BHQ', model: 'A320neo', seats: 180, fare: 4500 },
    { flightNumber: `B2${tag}21`, originIata: 'BOM', destinationIata: 'SIN', day, depH: 9, depM: 15, durationMin: 320, tail: 'VT-BHR', model: 'B787-9', seats: 290, fare: 18600 },
    { flightNumber: `B2${tag}22`, originIata: 'BOM', destinationIata: 'DXB', day, depH: 9, depM: 40, durationMin: 200, tail: 'VT-BHS', model: 'A320neo', seats: 180, fare: 10200 },
    { flightNumber: `B2${tag}23`, originIata: 'BOM', destinationIata: 'LHR', day, depH: 10, depM: 10, durationMin: 580, tail: 'VT-BHT', model: 'B787-9', seats: 290, fare: 35600 },
    // Europe overnight: leaves on this date, connects into the next day's Asia outbound bank.
    { flightNumber: `B2${tag}31`, originIata: 'LHR', destinationIata: 'DEL', day, depH: 19, depM: 40, durationMin: 540, tail: 'VT-BHU', model: 'B787-9', seats: 290, fare: 33800 },
    { flightNumber: `B2${tag}32`, originIata: 'FRA', destinationIata: 'DEL', day, depH: 20, depM: 10, durationMin: 500, tail: 'VT-BHV', model: 'A350-900', seats: 300, fare: 31200 },
    { flightNumber: `B2${tag}33`, originIata: 'LHR', destinationIata: 'BOM', day, depH: 20, depM: 20, durationMin: 555, tail: 'VT-BHW', model: 'B787-9', seats: 290, fare: 34900 },
  ];
}

async function upsertRow(row: Row): Promise<void> {
  const departureUtc =
    row.hoursFromNow != null ? new Date(Date.now() + row.hoursFromNow * 3_600_000) : utcBank(row.day, row.depH, row.depM);
  const arrivalUtc = new Date(departureUtc.getTime() + row.durationMin * 60_000);
  await FlightSchedule.updateOne(
    { flightNumber: row.flightNumber },
    {
      $set: {
        flightNumber: row.flightNumber,
        originIata: row.originIata,
        destinationIata: row.destinationIata,
        departureUtc,
        arrivalUtc,
        aircraftRegistration: row.tail,
        aircraftModel: row.model,
        seatsTotal: row.seats,
        baseFareINR: row.fare,
        gstRatePct: 5,
        status: row.status ?? 'SCHEDULED',
        dataLabel: 'SIMULATED',
      },
      $setOnInsert: { seatsAvailable: row.seats },
    },
    { upsert: true }
  );
}

export async function seedPhase4Data(): Promise<void> {
  // Canonical pair the revenue tests book: BH402 fare stays ₹10,000.
  // BH403 arrives into DEL, BH510 leaves for SIN after a legal international MCT.
  const dxbDelDep = utcBank(7, 1, 40);
  const dxbDelArr = new Date(dxbDelDep.getTime() + 220 * 60_000);
  const delSinDep = new Date(dxbDelArr.getTime() + 190 * 60_000);

  const pinned: Array<Row & { departureUtc: Date; arrivalUtc: Date }> = [
    {
      flightNumber: 'BH403',
      originIata: 'DXB',
      destinationIata: 'DEL',
      day: 7,
      depH: 1,
      depM: 40,
      durationMin: 220,
      tail: 'VT-BHA',
      model: 'A320neo',
      seats: 180,
      fare: 10500,
      departureUtc: dxbDelDep,
      arrivalUtc: dxbDelArr,
    },
    {
      flightNumber: 'BH510',
      originIata: 'DEL',
      destinationIata: 'SIN',
      day: 7,
      depH: 8,
      depM: 50,
      durationMin: 335,
      tail: 'VT-BHB',
      model: 'A350-900',
      seats: 280,
      fare: 18500,
      departureUtc: delSinDep,
      arrivalUtc: new Date(delSinDep.getTime() + 335 * 60_000),
    },
    {
      flightNumber: 'BH402',
      originIata: 'DEL',
      destinationIata: 'DXB',
      day: 7,
      depH: 9,
      depM: 10,
      durationMin: 215,
      tail: 'VT-BHC',
      model: 'A320neo',
      seats: 180,
      fare: 10000,
      departureUtc: utcBank(7, 9, 10),
      arrivalUtc: new Date(utcBank(7, 9, 10).getTime() + 215 * 60_000),
    },
  ];

  for (const row of pinned) {
    await FlightSchedule.updateOne(
      { flightNumber: row.flightNumber },
      {
        $set: {
          flightNumber: row.flightNumber,
          originIata: row.originIata,
          destinationIata: row.destinationIata,
          departureUtc: row.departureUtc,
          arrivalUtc: row.arrivalUtc,
          aircraftRegistration: row.tail,
          aircraftModel: row.model,
          seatsTotal: row.seats,
          baseFareINR: row.fare,
          gstRatePct: 5,
          status: 'SCHEDULED',
          dataLabel: 'SIMULATED',
        },
        $setOnInsert: { seatsAvailable: row.seats },
      },
      { upsert: true }
    );
  }

  // Repeat the hub bank so return dates and Europe-overnight connections have a next-morning wave.
  for (const day of [7, 8, 14, 15]) {
    for (const row of asiaBank(day)) {
      await upsertRow(row);
    }
  }

  // Mirror of the pinned DXB-DEL-SIN and DEL-DXB waves on the other sale dates.
  for (const day of [8, 14, 15]) {
    const dep = utcBank(day, 1, 40);
    const arr = new Date(dep.getTime() + 220 * 60_000);
    const sinDep = new Date(arr.getTime() + 190 * 60_000);
    const tag = String(day).padStart(2, '0');
    await upsertRow({
      flightNumber: `B2${tag}41`,
      originIata: 'DXB',
      destinationIata: 'DEL',
      day,
      depH: 1,
      depM: 40,
      durationMin: 220,
      tail: 'VT-BHA',
      model: 'A320neo',
      seats: 180,
      fare: 10800,
    });
    await FlightSchedule.updateOne(
      { flightNumber: `B2${tag}42` },
      {
        $set: {
          flightNumber: `B2${tag}42`,
          originIata: 'DEL',
          destinationIata: 'SIN',
          departureUtc: sinDep,
          arrivalUtc: new Date(sinDep.getTime() + 335 * 60_000),
          aircraftRegistration: 'VT-BHB',
          aircraftModel: 'A350-900',
          seatsTotal: 280,
          baseFareINR: 18500,
          gstRatePct: 5,
          status: 'SCHEDULED',
          dataLabel: 'SIMULATED',
        },
        $setOnInsert: { seatsAvailable: 280 },
      },
      { upsert: true }
    );
    await upsertRow({
      flightNumber: `B2${tag}43`,
      originIata: 'DEL',
      destinationIata: 'DXB',
      day,
      depH: 9,
      depM: 10,
      durationMin: 215,
      tail: 'VT-BHC',
      model: 'A320neo',
      seats: 180,
      fare: 10900,
    });
  }

  // Today's flying programme for the OCC board (not a substitute for the sale banks).
  const ops: Row[] = [
    { flightNumber: 'BH101', originIata: 'DEL', destinationIata: 'BOM', day: 0, depH: 0, depM: 0, durationMin: 130, tail: 'VT-BHA', model: 'A320neo', seats: 180, fare: 5400, hoursFromNow: -1.3 },
    { flightNumber: 'BH104', originIata: 'DEL', destinationIata: 'DXB', day: 0, depH: 0, depM: 0, durationMin: 215, tail: 'VT-BHC', model: 'A320neo', seats: 180, fare: 10000, hoursFromNow: -0.4 },
    { flightNumber: 'BH106', originIata: 'BLR', destinationIata: 'DEL', day: 0, depH: 0, depM: 0, durationMin: 155, tail: 'VT-BHH', model: 'A320neo', seats: 180, fare: 6100, hoursFromNow: 0.55 },
    { flightNumber: 'BH102', originIata: 'BOM', destinationIata: 'DEL', day: 0, depH: 0, depM: 0, durationMin: 130, tail: 'VT-BHG', model: 'A320neo', seats: 180, fare: 5400, hoursFromNow: 1.6 },
    { flightNumber: 'BH105', originIata: 'DEL', destinationIata: 'SIN', day: 0, depH: 0, depM: 0, durationMin: 340, tail: 'VT-BHB', model: 'A350-900', seats: 280, fare: 18500, hoursFromNow: 3.5 },
    { flightNumber: 'BH107', originIata: 'HYD', destinationIata: 'BOM', day: 0, depH: 0, depM: 0, durationMin: 95, tail: 'VT-BHI', model: 'A320neo', seats: 180, fare: 3900, hoursFromNow: 5.2 },
    { flightNumber: 'BH108', originIata: 'AMD', destinationIata: 'DEL', day: 0, depH: 0, depM: 0, durationMin: 105, tail: 'VT-BHJ', model: 'A320neo', seats: 180, fare: 4200, hoursFromNow: -4, status: 'ARRIVED' },
    // Below minimum connect time on purpose: OCC must flag it, and search must not sell it.
    { flightNumber: 'BH181', originIata: 'DXB', destinationIata: 'DEL', day: 0, depH: 0, depM: 0, durationMin: 220, tail: 'VT-BHD', model: 'A320neo', seats: 180, fare: 11200, hoursFromNow: -3.2 },
    { flightNumber: 'BH182', originIata: 'DEL', destinationIata: 'SIN', day: 0, depH: 0, depM: 0, durationMin: 335, tail: 'VT-BHM', model: 'A350-900', seats: 300, fare: 18500, hoursFromNow: 0.7, status: 'DELAYED' },
  ];
  for (const row of ops) await upsertRow(row);
}
