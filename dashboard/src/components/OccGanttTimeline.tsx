import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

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

function utcDayKey(iso: string): string {
  return iso.slice(0, 10);
}

interface PlacedFlight {
  flight: GanttFlight;
  leftPct: number;
  widthPct: number;
  lane: number;
}

function assignLanes(flights: GanttFlight[]): { placed: PlacedFlight[]; laneCount: number } {
  const sorted = [...flights].sort(
    (a, b) => new Date(a.departureUtc).getTime() - new Date(b.departureUtc).getTime()
  );
  const laneEnds: number[] = [];
  const placed: PlacedFlight[] = [];

  for (const f of sorted) {
    const dep = new Date(f.departureUtc);
    const arr = new Date(f.arrivalUtc);
    const startHr = dep.getUTCHours() + dep.getUTCMinutes() / 60;
    const durHr = Math.max(2.0, (arr.getTime() - dep.getTime()) / 3_600_000);
    const leftPct = Math.min(84, (startHr / 24) * 100);
    const widthPct = Math.min(99 - leftPct, Math.max(12, (durHr / 24) * 100));
    const endPct = leftPct + widthPct;

    let lane = laneEnds.findIndex((end) => leftPct >= end + 0.8);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(endPct);
    } else {
      laneEnds[lane] = endPct;
    }

    placed.push({ flight: f, leftPct, widthPct, lane });
  }

  return { placed, laneCount: Math.max(1, laneEnds.length) };
}

export function OccGanttTimeline({ flights }: { flights: GanttFlight[] }) {
  const availableDays = useMemo(() => {
    const days = Array.from(new Set(flights.map((f) => utcDayKey(f.departureUtc)))).sort();
    return days;
  }, [flights]);

  const [selectedDay, setSelectedDay] = useState<string>('');
  const activeDay = availableDays.includes(selectedDay) ? selectedDay : availableDays[0] || new Date().toISOString().slice(0, 10);
  const activeIdx = availableDays.indexOf(activeDay);

  const dayFlights = useMemo(
    () => flights.filter((f) => utcDayKey(f.departureUtc) === activeDay),
    [flights, activeDay]
  );

  const allTails = useMemo(
    () => Array.from(new Set(flights.map((f) => f.aircraftRegistration))).sort(),
    [flights]
  );

  const modelByTail = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of flights) {
      if (!m.has(f.aircraftRegistration)) m.set(f.aircraftRegistration, f.aircraftModel);
    }
    return m;
  }, [flights]);

  const nowDate = new Date();
  const nowPct = ((nowDate.getUTCHours() + nowDate.getUTCMinutes() / 60) / 24) * 100;

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {/* Clean UTC Day Navigator */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn-outline"
            style={{ padding: '4px 8px' }}
            disabled={activeIdx <= 0}
            onClick={() => setSelectedDay(availableDays[activeIdx - 1])}
            aria-label="Previous UTC day"
          >
            <ChevronLeft size={14} />
          </button>
          <select
            className="input mono"
            style={{ width: 150, padding: '5px 8px', fontSize: 11.5 }}
            value={activeDay}
            onChange={(e) => setSelectedDay(e.target.value)}
            aria-label="Select UTC day"
          >
            {availableDays.length === 0 ? (
              <option value={activeDay}>{activeDay} UTC</option>
            ) : (
              availableDays.map((d) => (
                <option key={d} value={d}>{d} UTC</option>
              ))
            )}
          </select>
          <button
            type="button"
            className="btn-outline"
            style={{ padding: '4px 8px' }}
            disabled={activeIdx === -1 || activeIdx >= availableDays.length - 1}
            onClick={() => setSelectedDay(availableDays[activeIdx + 1])}
            aria-label="Next UTC day"
          >
            <ChevronRight size={14} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 11, color: 'var(--text-muted)' }}>
          <span><strong>{dayFlights.length}</strong> flight(s) on {activeDay}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--success)' }} /> On Time
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--warning)' }} /> Delayed
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--error)' }} /> Cancelled
          </span>
        </div>
      </div>

      {/* Zero-Overlap Timeline Grid */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 10, background: 'var(--bg)', overflowX: 'auto' }}>
        <div style={{ minWidth: 720 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '126px 1fr', borderBottom: '1px solid var(--border)', background: 'var(--surface-elevated)' }}>
            <div className="mono" style={{ padding: '9px 12px', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>
              TAIL / REG
            </div>
            <div style={{ position: 'relative', height: 32, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 10px' }}>
              {HOURS.map((h) => (
                <span key={h} className="mono" style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)' }}>
                  {String(h).padStart(2, '0')}Z
                </span>
              ))}
            </div>
          </div>

          {allTails.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
              No scheduled flights loaded yet. Publish a route or approve a fleet proposal.
            </div>
          ) : (
            allTails.map((tail) => {
              const tailFlights = dayFlights.filter((f) => f.aircraftRegistration === tail);
              const { placed, laneCount } = assignLanes(tailFlights);
              const rowHeight = Math.max(54, 14 + laneCount * 42);

              return (
                <div
                  key={tail}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '126px 1fr',
                    borderBottom: '1px solid var(--border)',
                    minHeight: rowHeight,
                  }}
                >
                  <div style={{ padding: '8px 12px', borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column', justifyContent: 'center', background: 'var(--surface)' }}>
                    <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>{tail}</span>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>
                      {modelByTail.get(tail) || 'Standby'}
                    </span>
                  </div>

                  <div
                    style={{
                      position: 'relative',
                      background: 'repeating-linear-gradient(90deg, transparent 0%, transparent calc(12.5% - 1px), var(--border) 12.5%)',
                    }}
                  >
                    {/* Live UTC NOW line */}
                    <div
                      style={{
                        position: 'absolute',
                        top: 0,
                        bottom: 0,
                        left: `${nowPct}%`,
                        width: 1.5,
                        background: 'var(--error)',
                        opacity: 0.65,
                        zIndex: 2,
                      }}
                      title={`Current UTC: ${nowDate.toISOString().slice(11, 16)}Z`}
                    />

                    {placed.length === 0 ? (
                      <div style={{ height: '100%', display: 'flex', alignItems: 'center', paddingLeft: 14, fontSize: 11, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        Standby on {activeDay}
                      </div>
                    ) : (
                      placed.map(({ flight: f, leftPct, widthPct, lane }) => {
                        const lf = Math.round(((f.seatsTotal - f.seatsAvailable) / Math.max(1, f.seatsTotal)) * 100);
                        const barBg =
                          f.status === 'DELAYED'
                            ? 'var(--warning-soft)'
                            : f.status === 'CANCELLED'
                              ? 'var(--error-soft)'
                              : 'var(--success-soft)';
                        const barBorder =
                          f.status === 'DELAYED'
                            ? 'var(--warning)'
                            : f.status === 'CANCELLED'
                              ? 'var(--error)'
                              : 'var(--success)';

                        return (
                          <div
                            key={f._id}
                            title={`${f.flightNumber} ${f.originIata}→${f.destinationIata} | ${f.departureUtc.slice(11, 16)}Z–${f.arrivalUtc.slice(11, 16)}Z | ${lf}% LF | ${f.status}`}
                            style={{
                              position: 'absolute',
                              top: 8 + lane * 42,
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                              height: 36,
                              borderRadius: 7,
                              background: barBg,
                              border: `1px solid ${barBorder}`,
                              borderLeftWidth: 3,
                              padding: '3px 8px',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'center',
                              overflow: 'hidden',
                              zIndex: 3,
                              boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
                            }}
                          >
                            <div className="mono" style={{ fontSize: 10, fontWeight: 700, whiteSpace: 'nowrap', color: 'var(--text)' }}>
                              {f.flightNumber} · {f.originIata}→{f.destinationIata}
                            </div>
                            <div style={{ fontSize: 9.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                              LF {lf}% · {f.seatsAvailable} left
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
