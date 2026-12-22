import { CommercialLaunchState, ReadinessItem } from '../models/Readiness';
import { Station } from '../models/Station';
import { TrafficRight } from '../models/TrafficRight';
import { InventoryItem, Vendor } from '../models/Procurement';

const MANDATORY_LAUNCH_ITEMS = [
  {
    itemCode: 'AOC-01',
    category: 'COMPANY_OWNERSHIP',
    title: 'Company incorporation, ownership records, board approvals & funding evidence',
    description: 'Verified shareholding structure, board launch resolution, capital proof, and aviation insurance binder.',
    ownerName: 'Legal Counsel',
    ownerRole: 'MD',
    sourceRef: 'DGCA CAP 3100 / MoCA Guidelines (validate with aviation lawyer)',
  },
  {
    itemCode: 'AOC-02',
    category: 'DGCA_AOC',
    title: 'DGCA Air Operator Certificate (AOC) application & inspections',
    description: 'Formal AOC application, document evaluation, base inspections, and authority sign-off.',
    ownerName: 'Accountable Executive',
    ownerRole: 'MD',
    sourceRef: 'https://www.dgca.gov.in/',
  },
  {
    itemCode: 'AOC-03',
    category: 'POST_HOLDERS',
    title: 'Approved organisation structure & nominated post holders',
    description: 'Accountable Executive, Head of Flight Operations, Safety, Compliance, Engineering, and Security.',
    ownerName: 'Chief Safety Officer',
    ownerRole: 'SAFETY',
    sourceRef: 'DGCA CAR Section 3 / Air Operator Certification',
  },
  {
    itemCode: 'AOC-04',
    category: 'MANUALS_SMS_ERP',
    title: 'Operations Manual, SMS, ERP, Security, Training & Maintenance Control manuals',
    description: 'Controlled revisions approved by relevant authorities where applicable.',
    ownerName: 'Head of Safety & Quality',
    ownerRole: 'SAFETY',
    sourceRef: 'DGCA CAR / BCAS Security Programme',
  },
  {
    itemCode: 'AOC-05',
    category: 'AIRCRAFT_DOCS',
    title: 'Aircraft registration, CofA, insurance, noise/emissions & lease/import records',
    description: 'Verified airworthiness documentation and approved maintenance programme per tail.',
    ownerName: 'Chief Engineer',
    ownerRole: 'ENGINEER',
    sourceRef: 'DGCA Section 2 Airworthiness',
  },
  {
    itemCode: 'AOC-06',
    category: 'ROUTES_SLOTS_CONTRACTS',
    title: 'Route permissions, traffic rights, slots, ground handling, fuel & catering contracts',
    description: 'Signed station agreements and verified slot evidence at both origin and destination.',
    ownerName: 'Station Manager',
    ownerRole: 'STATION_MANAGER',
    sourceRef: 'Airport Coordinator & Bilateral ASA',
  },
  {
    itemCode: 'AOC-07',
    category: 'SYSTEMS_READINESS',
    title: 'Reservation, ticketing, payment, DCS, operational control & support readiness',
    description: 'End-to-end IT, payment settlement, customer support, and cybersecurity resilience sign-off.',
    ownerName: 'Head of IT & Commercial',
    ownerRole: 'FINANCE',
    sourceRef: 'Internal Launch Readiness Standard',
  },
  {
    itemCode: 'AOC-08',
    category: 'TRIALS_AND_SIGNOFF',
    title: 'Proving/demonstration flights, emergency exercises & final launch sign-off',
    description: 'Completed trial flights where required, tabletop/live emergency exercise, and MD sign-off.',
    ownerName: 'Accountable Executive',
    ownerRole: 'MD',
    sourceRef: 'DGCA CAP 3100 Proving Flights',
  },
] as const;

export async function seedPhase2Data(): Promise<void> {
  await CommercialLaunchState.updateOne(
    { singletonKey: 'LAUNCH_GATE' },
    { $setOnInsert: { singletonKey: 'LAUNCH_GATE', commercialOperationsStarted: false, lastGatePassed: false } },
    { upsert: true }
  );

  for (const item of MANDATORY_LAUNCH_ITEMS) {
    await ReadinessItem.updateOne(
      { itemCode: item.itemCode },
      {
        $setOnInsert: {
          ...item,
          mandatory: true,
          status: 'NOT_STARTED',
          evidenceVerified: false,
          planningAssumption: true,
          dataLabel: 'UNVERIFIED',
        },
      },
      { upsert: true }
    );
  }

  const stations = [
    {
      iata: 'DEL',
      icao: 'VIDP',
      airportName: 'Indira Gandhi International Airport',
      city: 'New Delhi',
      country: 'India',
      isHub: true,
      maxRunwayLengthM: 4430,
      terminals: ['T3'],
      totalGates: 6,
      contactStands: 4,
      remoteStands: 2,
      maxTurnaroundsPerHour: 3,
      contacts: {
        stationManagerName: 'DEL Station Manager (Pending)',
        dutyPhone: '+91-11-0000-0001',
        emergencyPhone: '+91-11-0000-0911',
        escalationEmail: 'del-station@bharatairlines.in',
      },
      slots: [
        {
          slotId: 'DEL-S27-DEP-01',
          season: 'S27',
          movementType: 'DEPARTURE',
          timeUtc: '02:30',
          daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
          status: 'REQUESTED',
          conditions: 'Slot not yet confirmed by coordinator.',
        },
      ],
      charges: [
        {
          chargeType: 'LANDING',
          amount: 42000,
          currency: 'INR',
          effectiveFrom: new Date('2026-04-01'),
          unit: 'per arrival (planning estimate)',
          dataLabel: 'ESTIMATED',
        },
      ],
      openingChecklist: [
        { key: 'GHA_SIGNED', label: 'Ground handling agreement signed', completed: false },
        { key: 'FUEL_SIGNED', label: 'Fuel supplier contract active', completed: false },
        { key: 'SLOT_EVIDENCE', label: 'Confirmed slot evidence archived', completed: false },
      ],
      dataLabel: 'SIMULATED',
    },
    {
      iata: 'DXB',
      icao: 'OMDB',
      airportName: 'Dubai International Airport',
      city: 'Dubai',
      country: 'United Arab Emirates',
      isHub: false,
      maxRunwayLengthM: 4450,
      terminals: ['T1'],
      totalGates: 2,
      contactStands: 1,
      remoteStands: 1,
      maxTurnaroundsPerHour: 1,
      contacts: {
        stationManagerName: 'DXB Station Manager (Pending)',
        dutyPhone: '+971-4-000-0001',
        emergencyPhone: '+971-4-000-0911',
        escalationEmail: 'dxb-station@bharatairlines.in',
      },
      slots: [],
      charges: [
        {
          chargeType: 'LANDING',
          amount: 3800,
          currency: 'AED',
          effectiveFrom: new Date('2026-04-01'),
          unit: 'per arrival (planning estimate)',
          dataLabel: 'ESTIMATED',
        },
      ],
      openingChecklist: [
        { key: 'GHA_SIGNED', label: 'Ground handling agreement signed', completed: false },
        { key: 'SLOT_EVIDENCE', label: 'Confirmed slot evidence archived', completed: false },
      ],
      dataLabel: 'SIMULATED',
    },
  ];

  for (const st of stations) {
    await Station.updateOne({ iata: st.iata }, { $setOnInsert: st }, { upsert: true });
  }

  await TrafficRight.updateOne(
    { routeCode: 'DEL-DXB' },
    {
      $setOnInsert: {
        routeCode: 'DEL-DXB',
        originIata: 'DEL',
        destinationIata: 'DXB',
        countryPair: 'IN-AE',
        isInternational: true,
        bilateralAgreementRef: 'Not verified',
        approvalAuthority: 'DGCA / MoCA / GCAA',
        trafficRightsScope: 'Not verified',
        weeklyFrequencyLimit: 0,
        status: 'NOT_VERIFIED',
        dataLabel: 'UNVERIFIED',
        visaRules: [
          {
            passengerNationality: 'IN',
            transitRequired: false,
            entryVisaRequired: true,
            notes: 'Verify current UAE entry rules before departure.',
            sourceRef: 'Official UAE immigration guidance (unverified placeholder)',
            lastCheckedDate: new Date('2026-01-01'),
          },
        ],
      },
    },
    { upsert: true }
  );

  await Vendor.updateOne(
    { vendorCode: 'VND-PARTS-01' },
    {
      $setOnInsert: {
        vendorCode: 'VND-PARTS-01',
        name: 'AeroSpares India Pvt Ltd (Planning Vendor)',
        category: 'PARTS',
        approved: true,
        ownershipDeclarationOnFile: true,
        sanctionsScreeningStatus: 'CLEARED',
        safetyRecordSummary: 'Placeholder approved vendor for simulator workflow.',
        scorecard: { price: 82, quality: 88, delivery: 85, safety: 92, reliability: 86, complaintRatePct: 1.2 },
        dataLabel: 'SIMULATED',
      },
    },
    { upsert: true }
  );

  await InventoryItem.updateOne(
    { sku: 'SPARE-BRAKE-A320' },
    {
      $setOnInsert: {
        sku: 'SPARE-BRAKE-A320',
        name: 'A320neo Main Wheel Brake Assembly',
        category: 'PARTS',
        quantityOnHand: 4,
        reorderPoint: 2,
        leadTimeDays: 14,
        criticalSpare: true,
        storageCondition: 'Climate-controlled bonded store',
        unitValuationINR: 1850000,
        dataLabel: 'ESTIMATED',
      },
    },
    { upsert: true }
  );
}
