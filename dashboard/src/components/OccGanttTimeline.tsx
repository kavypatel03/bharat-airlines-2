interface GanttFlight {
  _id: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  departureUtc: string;
  arrivalUtc: string;
  aircraftRegistration: string;
  aircraftModel: string;
  seatsAvailable: number;
  seatsTotal: number;
  status: string;
}

const HOURS = [0, 3, 6, 9, 12, 15, 18, 21, 24];

export function OccGanttTimeline({ flights }: { flights: GanttFlight[] }) {
  // Group live flights by aircraft tail registration (NetLine/Ops style Y-axis)
  const tails = Array.from(new Set(['VT-BHA', ...flights.map((f) => f.aircraftRegistration)]));

  const nowDate = new Date();
  const nowPct = ((nowDate.getUTCHours() + nowDate.getUTCMinutes() / 60) / 24) * 100;

  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 8, background: 'var(--bg)', overflowX: 'auto' }}>
      <div style={{ minWidth: 640 }}>
        {/* Header X-Axis UTC */}
        <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', borderBottom: '1px solid var(--border)', background: 'var(--surface-elevated)' }}>
          <div style={{ padding: '8px 10px', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>
            TAIL / REG
          </div>
          <div style={{ position: 'relative', height: 28, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 8px' }}>
            {HOURS.map((h) => (
              <span key={h} className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                {String(h).padStart(2, '0')}Z
              </span>
            ))}
          </div>
        </div>

        {/* Rows */}
        {tails.map((tail) => {
          const tailFlights = flights.filter((f) => f.aircraftRegistration === tail);
          return (
            <div key={tail} style={{ display: 'grid', gridTemplateColumns: '110px 1fr', borderBottom: '1px solid var(--border)', minHeight: 54 }}>
              <div style={{ padding: '10px', borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>{tail}</span>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  {tailFlights[0]?.aircraftModel || 'Standby'}
                </span>
              </div>

              <div style={{ position: 'relative', background: 'repeating-linear-gradient(90deg, transparent 0%, transparent 12.4%, rgba(36,48,64,0.35) 12.5%)' }}>
                {/* Live Red NOW marker */}
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${nowPct}%`,
                    width: 1.5,
                    background: 'var(--error)',
                    zIndex: 5,
                  }}
                  title={`Current UTC: ${nowDate.toISOString().slice(11, 16)}Z`}
                />

                {tailFlights.length === 0 ? (
                  <div style={{ height: '100%', display: 'flex', alignItems: 'center', paddingLeft: 12, fontSize: 11, color: 'var(--text-muted)' }}>
                    No flights assigned — available for rotation
                  </div>
                ) : (
                  tailFlights.map((f, idx) => {
                    const dep = new Date(f.departureUtc);
                    const arr = new Date(f.arrivalUtc);
                    const startHr = dep.getUTCHours() + dep.getUTCMinutes() / 60;
                    const durHr = Math.max(1.8, (arr.getTime() - dep.getTime()) / 3_600_000);
                    const leftPct = Math.min(82, (startHr / 24) * 100);
                    const widthPct = Math.min(98 - leftPct, (durHr / 24) * 100);
                    const lf = Math.round(((f.seatsTotal - f.seatsAvailable) / Math.max(1, f.seatsTotal)) * 100);

                    const barBg =
                      f.status === 'DELAYED'
                        ? 'rgba(245,158,11,0.22)'
                        : f.status === 'CANCELLED'
                        ? 'rgba(239,68,68,0.22)'
                        : 'rgba(34,197,94,0.20)';
                    const barBorder =
                      f.status === 'DELAYED'
                        ? 'var(--warning)'
                        : f.status === 'CANCELLED'
                        ? 'var(--error)'
                        : 'var(--success)';

                    return (
                      <div
                        key={f._id}
                        title={`${f.flightNumber} ${f.originIata}→${f.destinationIata} | ${f.seatsTotal - f.seatsAvailable}/${f.seatsTotal} pax (${lf}% LF) | ${f.status}`}
                        style={{
                          position: 'absolute',
                          top: idx % 2 === 0 ? 8 : 28,
                          left: `${leftPct}%`,
                          width: `${Math.max(16, widthPct)}%`,
                          height: 36,
                          borderRadius: 5,
                          background: barBg,
                          border: `1px solid ${barBorder}`,
                          padding: '3px 7px',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          cursor: 'default',
                        }}
                      >
                        <div className="mono" style={{ fontSize: 10, fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {f.flightNumber} · {f.originIata}→{f.destinationIata}
                        </div>
                        <div style={{ fontSize: 9, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          LF {lf}% · {f.seatsAvailable} left
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
