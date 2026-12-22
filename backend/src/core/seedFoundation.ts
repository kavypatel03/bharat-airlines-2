import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { User } from '../models/User';
import { ChartAccount } from '../models/DoubleEntryLedger';
import { DataSource } from '../models/DataSource';
import { SimulationClock } from '../models/SimulationClock';
import { FreeTierCost } from '../models/FreeTierCost';

const STANDARD_CHART_OF_ACCOUNTS = [
  { code: '1010', name: 'Cash & Bank Balances', type: 'ASSET', normalBalance: 'DEBIT', description: 'Unrestricted operating bank cash.' },
  { code: '1200', name: 'Accounts Receivable — Agencies & Corporate', type: 'ASSET', normalBalance: 'DEBIT', description: 'Pending settlements from corporate/partner sales.' },
  { code: '1300', name: 'Prepaid Insurance & Maintenance Reserves', type: 'ASSET', normalBalance: 'DEBIT', description: 'Aircraft maintenance reserve deposits.' },
  { code: '2100', name: 'Deferred / Unearned Ticket Revenue', type: 'LIABILITY', normalBalance: 'CREDIT', description: 'Air Traffic Liability for tickets sold but not yet flown.' },
  { code: '2200', name: 'GST & Airport Tax Payable', type: 'LIABILITY', normalBalance: 'CREDIT', description: 'Collected taxes payable to authorities.' },
  { code: '2300', name: 'Passenger Refund Liability', type: 'LIABILITY', normalBalance: 'CREDIT', description: 'Approved refunds pending settlement.' },
  { code: '2500', name: 'Aviation Loans Payable', type: 'LIABILITY', normalBalance: 'CREDIT', description: 'Long-term financing principal.' },
  { code: '3010', name: 'Share Capital / Founder Equity', type: 'EQUITY', normalBalance: 'CREDIT', description: 'Paid-in equity capital.' },
  { code: '4010', name: 'Flown Passenger Revenue', type: 'REVENUE', normalBalance: 'CREDIT', description: 'Revenue recognized only when coupon is flown.' },
  { code: '4020', name: 'Ancillary & Package Revenue', type: 'REVENUE', normalBalance: 'CREDIT', description: 'Bags, seats, meals, hotel/taxi packages.' },
  { code: '4030', name: 'Cargo & Mail Revenue', type: 'REVENUE', normalBalance: 'CREDIT', description: 'Belly-hold cargo and mail revenue.' },
  { code: '5010', name: 'Aviation Fuel (ATF) Expense', type: 'EXPENSE', normalBalance: 'DEBIT', description: 'Jet fuel consumption across sectors.' },
  { code: '5020', name: 'Maintenance & Engineering Expense', type: 'EXPENSE', normalBalance: 'DEBIT', description: 'Scheduled checks, defects, and spares.' },
  { code: '5030', name: 'Crew & Workforce Salaries', type: 'EXPENSE', normalBalance: 'DEBIT', description: 'Payroll and training costs.' },
  { code: '5040', name: 'Airport, Handling & Navigation Charges', type: 'EXPENSE', normalBalance: 'DEBIT', description: 'Landing, parking, ground handling, overflight fees.' },
] as const;

const INITIAL_DATA_SOURCES = [
  {
    sourceKey: 'DGCA_CAR',
    sourceName: 'DGCA Civil Aviation Requirements (CAR)',
    owner: 'Safety & Compliance',
    urlOrDocumentRef: 'https://www.dgca.gov.in/',
    licenceAndTerms: 'Public Government Regulatory Publication',
    commercialUseAllowed: true,
    automatedAccessAllowed: false,
    updateFrequency: 'Upon regulatory amendment',
    fieldsUsed: ['FDTL limits', 'AOC readiness', 'Passenger rights'],
    dataLabel: 'MANUAL',
    qualityScore: 95,
    fallbackMethod: 'Freeze last verified CAR version with UNVERIFIED warning banner.',
  },
  {
    sourceKey: 'MEITY_DPDP_2025',
    sourceName: 'Digital Personal Data Protection Rules, 2025',
    owner: 'Legal & Privacy',
    urlOrDocumentRef: 'https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digital-Personal-',
    licenceAndTerms: 'Public Government Notification',
    commercialUseAllowed: true,
    automatedAccessAllowed: false,
    updateFrequency: 'Annual legal review',
    fieldsUsed: ['Consent records', 'Data export & deletion', 'Retention rules'],
    dataLabel: 'MANUAL',
    qualityScore: 92,
    fallbackMethod: 'Require qualified privacy counsel review before storing real customer data.',
  },
  {
    sourceKey: 'SIM_MARKET_DEMAND',
    sourceName: 'Internal Synthetic Demand & Competitor Fares',
    owner: 'Commercial & ML',
    urlOrDocumentRef: 'internal://ml-service/synthetic-demand',
    licenceAndTerms: 'Internal simulation model — no external fare scraping',
    commercialUseAllowed: true,
    automatedAccessAllowed: true,
    updateFrequency: 'Per simulation tick',
    fieldsUsed: ['Competitor fare ranges', 'Route demand elasticity', 'Customer choice scores'],
    dataLabel: 'SIMULATED',
    qualityScore: 65,
    fallbackMethod: 'Deterministic heuristic scoring with explicit SIMULATED label.',
  },
  {
    sourceKey: 'IATA_STANDARDS_REF',
    sourceName: 'IATA Public Overview (IOSA / NDC / ONE Order / Res 753)',
    owner: 'Operations & Architecture',
    urlOrDocumentRef: 'https://www.iata.org/en/programs/safety/audit/iosa/',
    licenceAndTerms: 'Public overview only; do not copy paid audit manuals',
    commercialUseAllowed: true,
    automatedAccessAllowed: false,
    updateFrequency: 'Semi-annual',
    fieldsUsed: ['Audit structure concepts', 'Offer/Order model', 'Baggage tracking stages'],
    dataLabel: 'MANUAL',
    qualityScore: 88,
    fallbackMethod: 'Link to official IATA pages without reproducing copyrighted manuals.',
  },
];

const INITIAL_FREE_TIER_COSTS = [
  {
    serviceKey: 'MONGODB_ATLAS',
    serviceName: 'MongoDB Atlas (M0 Free Tier)',
    category: 'DATABASE',
    tierType: 'FREE_TIER_MAY_BECOME_PAID',
    freeLimitSummary: '512 MB storage, shared cluster, no point-in-time production backup.',
    currentUsagePct: 5,
    warningThresholdPct: 75,
    estimatedMonthlyProductionINR: 5200,
    commercialUsePermittedOnFreeTier: false,
    dataLabel: 'ESTIMATED',
    notes: 'Suitable for development only. Upgrade to dedicated cluster before real customer data.',
  },
  {
    serviceKey: 'VERCEL_HOSTING',
    serviceName: 'Vercel Hobby / Pro',
    category: 'HOSTING',
    tierType: 'FREE_TIER_MAY_BECOME_PAID',
    freeLimitSummary: 'Hobby tier is non-commercial; Pro required for commercial deployments.',
    currentUsagePct: 10,
    warningThresholdPct: 80,
    estimatedMonthlyProductionINR: 1800,
    commercialUsePermittedOnFreeTier: false,
    dataLabel: 'ESTIMATED',
    notes: 'Verify current commercial terms before launch.',
  },
  {
    serviceKey: 'OPENSTREETMAP_LEAFLET',
    serviceName: 'OpenStreetMap + Leaflet',
    category: 'MAPS',
    tierType: 'GENUINELY_FREE',
    freeLimitSummary: 'Open-source library with attribution; avoid abusing public tile servers.',
    currentUsagePct: 8,
    warningThresholdPct: 80,
    estimatedMonthlyProductionINR: 0,
    commercialUsePermittedOnFreeTier: true,
    dataLabel: 'ESTIMATED',
    notes: 'Use self-hosted or commercial tile provider at scale.',
  },
  {
    serviceKey: 'LIVE_AVIATION_DATA',
    serviceName: 'Live Slot / GDS / Competitor Fare Feeds',
    category: 'AVIATION_DATA',
    tierType: 'PAID_LICENCE_REQUIRED',
    freeLimitSummary: 'No free commercial API exists for live airline schedules, GDS inventory, or fares.',
    currentUsagePct: 0,
    warningThresholdPct: 50,
    estimatedMonthlyProductionINR: 250000,
    commercialUsePermittedOnFreeTier: false,
    dataLabel: 'ESTIMATED',
    notes: 'Use clearly labelled SIMULATED data until formal agreements are signed.',
  },
];

export async function seedFoundationData(): Promise<void> {
  // 1. Standard airline Chart of Accounts
  for (const acc of STANDARD_CHART_OF_ACCOUNTS) {
    await ChartAccount.updateOne({ code: acc.code }, { $setOnInsert: acc }, { upsert: true });
  }

  // 2. Data Source Register (Prompt 4.3)
  for (const src of INITIAL_DATA_SOURCES) {
    await DataSource.updateOne({ sourceKey: src.sourceKey }, { $setOnInsert: src }, { upsert: true });
  }

  // 3. Free-Tier & Production Cost Register (Prompt 4.7)
  for (const cost of INITIAL_FREE_TIER_COSTS) {
    await FreeTierCost.updateOne({ serviceKey: cost.serviceKey }, { $setOnInsert: cost }, { upsert: true });
  }

  // 4. Separate Simulation Clock (Prompt 4.4)
  await SimulationClock.updateOne(
    { singletonKey: 'GLOBAL_CLOCK' },
    {
      $setOnInsert: {
        singletonKey: 'GLOBAL_CLOCK',
        simTime: new Date('2027-01-01T00:00:00.000Z'),
        mode: 'PAUSED',
        speedMultiplier: 1,
        lastUpdatedWallTime: new Date(),
        notes: 'Initial planning epoch kept separate from real-world clock.',
      },
    },
    { upsert: true }
  );

  // 5. Initial MD account
  if (env.mdInitialPassword) {
    const existingMd = await User.findOne({ email: env.mdInitialEmail.toLowerCase() });
    if (!existingMd) {
      const passwordHash = await bcrypt.hash(env.mdInitialPassword, 10);
      await User.create({
        email: env.mdInitialEmail.toLowerCase(),
        passwordHash,
        fullName: 'Managing Director & CEO',
        role: 'MD',
        active: true,
        mfaEnabled: false,
        sessionVersion: 1,
      });
    }
  }
}
