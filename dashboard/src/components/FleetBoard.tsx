import React from 'react';

export interface FleetAircraftCard {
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
  openNoGoDefects: number;
  currentFlight: {
    flightNumber: string;
    originIata: string;
    destinationIata: string;
    status: string;
    minutesToLanding: number;
    delayMinutes: number;
  } | null;
  nextDeparture: {
    flightNumber: string;
    originIata: string;
    destinationIata: string;
    etd: string;
  } | null;
}

function fmtMins(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${m}m`;
}

export function FleetBoard({
  aircraft,
  onSelect,
}: {
  aircraft: FleetAircraftCard[];
  onSelect: (registration: string) => void;
}) {
  if (!aircraft || aircraft.length === 0) {
    return (
      <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
        No aircraft inducted yet. Approve a lease or purchase proposal in the Decision Inbox to populate the Fleet Board.
      </p>
    );
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 14 }}>
      {aircraft.map((a) => {
        const statusColor =
          a.operationalStatus === 'READY'
            ? 'var(--success)'
            : a.operationalStatus === 'GROUNDED'
              ? 'var(--error)'
              : 'var(--warning)';

        let statusLine = 'On ground — awaiting next flight';
        if (a.currentFlight) {
          statusLine =
            a.currentFlight.minutesToLanding > 0
              ? `${a.currentFlight.flightNumber} ${a.currentFlight.originIata} to ${a.currentFlight.destinationIata}, ${fmtMins(a.currentFlight.minutesToLanding)} to landing`
              : `${a.currentFlight.flightNumber} ${a.currentFlight.originIata} to ${a.currentFlight.destinationIata} (${a.currentFlight.status})`;
        } else if (a.nextDeparture) {
          statusLine = `Next: ${a.nextDeparture.flightNumber} ${a.nextDeparture.originIata} → ${a.nextDeparture.destinationIata}`;
        }

        return (
          <div
            key={a.registration}
            onClick={() => onSelect(a.registration)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') onSelect(a.registration);
            }}
            style={{
              borderRadius: 12,
              overflow: 'hidden',
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ position: 'relative', height: 165, background: '#111820' }}>
              <img
                src={a.photoUrl}
                alt={`${a.modelCode} (${a.registration})`}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
              <span
                className="mono"
                style={{
                  position: 'absolute',
                  top: 10,
                  left: 10,
                  padding: '3px 8px',
                  borderRadius: 6,
                  background: 'rgba(14,20,24,0.82)',
                  color: '#E6ECEF',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {a.registration}
              </span>
              <span
                style={{
                  position: 'absolute',
                  top: 10,
                  right: 10,
                  padding: '3px 8px',
                  borderRadius: 999,
                  background: 'rgba(14,20,24,0.82)',
                  color: statusColor,
                  fontSize: 10,
                  fontWeight: 700,
                }}
              >
                {a.operationalStatus}
              </span>
            </div>
            <div style={{ padding: 12, display: 'grid', gap: 5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>{a.modelCode}</strong>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{a.ownership}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text)' }}>{statusLine}</div>
              <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--text-muted)' }}>
                <span>{a.totalFlightHours.toFixed(1)} hrs</span>
                <span>{a.totalCycles} cycles</span>
                <span>Base {a.baseAirportIata}</span>
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{a.photoCredit}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
