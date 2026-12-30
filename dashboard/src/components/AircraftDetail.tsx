import React from 'react';

interface DetailPayload {
  aircraft: {
    registration: string;
    modelCode: string;
    ownership: string;
    operationalStatus: string;
    baseAirportIata: string;
    photoUrl: string;
    photoCredit: string;
    totalFlightHours: number;
    totalCycles: number;
    ageYears: number;
    monthlyLeaseINR: number;
    purchasePriceINR: number;
    defects: Array<{ defectCode: string; description: string; severity: string; resolved: boolean }>;
    releaseRecords: Array<{ releaseId: string; engineerName: string; inspectionType: string; validUntil: string }>;
  };
  pastFlights: Array<{ flightNumber: string; originIata: string; destinationIata: string; departureUtc: string; status: string }>;
  upcomingFlights: Array<{
    flightNumber: string;
    originIata: string;
    destinationIata: string;
    departureUtc: string;
    arrivalUtc: string;
    status: string;
    delayMinutes?: number;
    delayReason?: string;
    delayedByFlightNumber?: string;
  }>;
}

export function AircraftDetail({ data, onBack }: { data: DetailPayload; onBack: () => void }) {
  const { aircraft, pastFlights, upcomingFlights } = data;
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <button className="btn-outline" style={{ width: 'fit-content', fontSize: 12, padding: '5px 12px' }} onClick={onBack}>
        ← Back to Fleet Board
      </button>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
        <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--bg)' }}>
          <img src={aircraft.photoUrl} alt={aircraft.modelCode} style={{ width: '100%', height: 220, objectFit: 'cover', display: 'block' }} />
          <div style={{ padding: 10, fontSize: 11, color: 'var(--text-muted)' }}>
            {aircraft.registration} · {aircraft.modelCode} · {aircraft.photoCredit}
          </div>
        </div>

        <div style={{ padding: 14, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--bg)', display: 'grid', gap: 6, fontSize: 13 }}>
          <strong style={{ fontSize: 16 }}>{aircraft.registration} — {aircraft.modelCode}</strong>
          <div>Status: <strong>{aircraft.operationalStatus}</strong> · Ownership: <strong>{aircraft.ownership}</strong></div>
          <div>Base: <strong>{aircraft.baseAirportIata}</strong> · Age: <strong>{aircraft.ageYears} yrs</strong></div>
          <div>Hours: <strong>{aircraft.totalFlightHours.toFixed(1)}</strong> · Cycles: <strong>{aircraft.totalCycles}</strong></div>
          {aircraft.monthlyLeaseINR > 0 && <div>Monthly Lease: <strong>₹{aircraft.monthlyLeaseINR.toLocaleString('en-IN')}</strong></div>}
          {aircraft.purchasePriceINR > 0 && <div>Purchase Price: <strong>₹{aircraft.purchasePriceINR.toLocaleString('en-IN')}</strong></div>}
          <div>Defects: <strong>{aircraft.defects.filter((d) => !d.resolved).length} open</strong> · Releases: <strong>{aircraft.releaseRecords.length}</strong></div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
        <div style={{ padding: 14, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--bg)' }}>
          <h3 style={{ fontSize: 13, marginBottom: 8 }}>Upcoming Flights (Next 14 Days)</h3>
          {upcomingFlights.length === 0 ? (
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No upcoming flights scheduled.</p>
          ) : (
            <div style={{ display: 'grid', gap: 6 }}>
              {upcomingFlights.slice(0, 14).map((f, idx) => (
                <div key={`${f.flightNumber}-${idx}`} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{f.flightNumber} ({f.originIata} → {f.destinationIata})</strong>
                    <span className="mono" style={{ fontSize: 10 }}>{f.status}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {new Date(f.departureUtc).toLocaleString()}
                    {(f.delayMinutes ?? 0) > 0 && (
                      <span style={{ color: 'var(--warning)', marginLeft: 8 }}>
                        Delayed +{f.delayMinutes}m{f.delayedByFlightNumber ? ` (via ${f.delayedByFlightNumber})` : ''}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ padding: 14, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--bg)' }}>
          <h3 style={{ fontSize: 13, marginBottom: 8 }}>Past Flights</h3>
          {pastFlights.length === 0 ? (
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No completed flights recorded yet.</p>
          ) : (
            <div style={{ display: 'grid', gap: 6 }}>
              {pastFlights.map((f, idx) => (
                <div key={`${f.flightNumber}-p-${idx}`} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12 }}>
                  <strong>{f.flightNumber}</strong> {f.originIata} → {f.destinationIata} · <span style={{ color: 'var(--text-muted)' }}>{f.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
