import { AircraftTail } from '../models/Airworthiness';
import { SafetyIndicator } from '../models/Safety';

export async function seedPhase3Data(): Promise<void> {
  await AircraftTail.updateOne(
    { registration: 'VT-BHA' },
    {
      $setOnInsert: {
        registration: 'VT-BHA',
        modelCode: 'A320neo',
        totalFlightHours: 1420,
        totalCycles: 890,
        ageYears: 1.2,
        nextInspectionDueAt: new Date(Date.now() + 90 * 86_400_000),
        maintenanceReserveINR: 45_000_000,
        engineHealthEstimate: {
          oilConsumptionStatus: 'NORMAL',
          vibrationTrend: 'STABLE',
          estimatedNextShopVisitHours: 18000,
          dataLabel: 'SIMULATED',
        },
        defects: [],
        releaseRecords: [
          {
            releaseId: 'REL-INIT-001',
            engineerName: 'Initial Planning Engineer',
            licenceNumber: 'DGCA-AME-PLANNING',
            inspectionType: 'DAILY',
            validUntil: new Date(Date.now() + 2 * 86_400_000),
            signedAt: new Date(),
          },
        ],
        lifeLimitedParts: [
          { partName: 'HPT Disk Stage 1', serialNumber: 'SN-LLP-1001', cyclesUsed: 890, cyclesLimit: 20000 },
        ],
        dataLabel: 'SIMULATED',
      },
    },
    { upsert: true }
  );

  const spis = [
    { code: 'SPI-01', name: 'Technical Dispatch Reliability', currentValue: 99.1, targetValue: 99.0, unit: '%', period: 'Monthly', dataLabel: 'SIMULATED' },
    { code: 'SPI-02', name: 'Unstable Approach Rate', currentValue: 0.4, targetValue: 0.5, unit: 'per 1000 sectors', period: 'Quarterly', dataLabel: 'SIMULATED' },
    { code: 'SPI-03', name: 'Overdue CAPA Actions', currentValue: 0, targetValue: 0, unit: 'count', period: 'Live', dataLabel: 'REAL' },
  ];
  for (const s of spis) {
    await SafetyIndicator.updateOne({ code: s.code }, { $setOnInsert: s }, { upsert: true });
  }
}
