import { AiAgentGovernance, CompetitorBenchmark } from '../models/CargoAndIntel';

export async function seedPhase5and6Data(): Promise<void> {
  const competitors = [
    {
      carrierCode: 'EK',
      carrierName: 'Emirates',
      segment: 'GLOBAL_HUB',
      publiclyDocumentedStrength: 'Global hub connectivity, premium cabin, lounges, cargo, 33 codeshare & 118 interline partners (2024-25 report).',
      sourceRef: 'https://www.emirates.com/media-centre/emirates-group-achieves-record-profit-of-aed-227-bn-us-62-bn-in-2024-25/',
      metrics: { connectionQualityScore: 95, seatProductScore: 92, baggageScore: 90, serviceScore: 91 },
      dataLabel: 'ESTIMATED',
    },
    {
      carrierCode: 'SQ',
      carrierName: 'Singapore Airlines',
      segment: 'SERVICE_LEADER',
      publiclyDocumentedStrength: 'Service excellence, next-generation cabin product investment, service training, and network connectivity (FY2024/25 report).',
      sourceRef: 'https://www.singaporeair.com/content/dam/sia/web-assets/pdfs/about-us/information-for-investors/annual-report/annualreport2425.pdf',
      metrics: { serviceScore: 96, seatProductScore: 94, connectionQualityScore: 91, loyaltyScore: 89 },
      dataLabel: 'ESTIMATED',
    },
    {
      carrierCode: 'EY',
      carrierName: 'Etihad Airways',
      segment: 'REGIONAL_HUB',
      publiclyDocumentedStrength: 'Premium product, Abu Dhabi hub strategy, and international partnerships.',
      sourceRef: 'Public carrier overview (verify route-level figures before comparison)',
      metrics: { seatProductScore: 89, connectionQualityScore: 86, serviceScore: 88 },
      dataLabel: 'UNVERIFIED',
    },
  ];
  for (const c of competitors) {
    await CompetitorBenchmark.updateOne({ carrierCode: c.carrierCode }, { $setOnInsert: c }, { upsert: true });
  }

  const agents = [
    {
      agentId: 'AI-CFO',
      name: 'CFO Advisor Agent',
      businessOwner: 'Managing Director',
      technicalOwner: 'Platform Engineering',
      purpose: 'Analyzes cash runway, double-entry trial balance, and financing options (advisory only).',
      modelVersion: '2.0.0-advisory',
      humanApprovalLimitINR: 0,
      prohibitedActions: ['SAFETY_RELEASE', 'AIRCRAFT_CERTIFICATION', 'LEGAL_APPROVAL', 'LOAN_EXECUTION', 'PO_ABOVE_LIMIT'],
      knownLimitations: 'Uses simulated market assumptions when live financial feeds are absent.',
      rollbackPlan: 'Disable agent recommendations and fall back to manual MD review.',
      biasCheckStatus: 'PASSED',
      dataLabel: 'MANUAL',
    },
    {
      agentId: 'AI-DISPATCH',
      name: 'Maintenance & Dispatch Advisor',
      businessOwner: 'Chief Safety Officer',
      technicalOwner: 'Platform Engineering',
      purpose: 'Flags defect trends and prepares work packs; cannot certify aircraft or accept dangerous goods.',
      modelVersion: '2.0.0-advisory',
      humanApprovalLimitINR: 0,
      prohibitedActions: ['SAFETY_RELEASE', 'AIRCRAFT_CERTIFICATION', 'ACCEPT_DANGEROUS_GOODS', 'LOWER_SAFETY_RISK_SCORE'],
      knownLimitations: 'Never substitutes for a licensed AME or DG-trained inspector.',
      rollbackPlan: 'Freeze advisory queue; require manual engineering control only.',
      biasCheckStatus: 'PASSED',
      dataLabel: 'MANUAL',
    },
  ];
  for (const a of agents) {
    await AiAgentGovernance.updateOne({ agentId: a.agentId }, { $setOnInsert: a }, { upsert: true });
  }
}
