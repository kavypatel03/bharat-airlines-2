import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface AvailableDateFare {
  minFareINR: number;
  stops: number;
  viaHub: string | null;
}

interface FareCalendarPickerProps {
  label?: string;
  value: string; // YYYY-MM-DD
  onChange: (dateStr: string) => void;
  origin: string;
  destination: string;
  /** Real Command Center scheduled dates mapped to lowest fare (direct or 1-stop). ZERO fake dates! */
  availableFaresByDate?: Record<string, AvailableDateFare>;
  baseLiveTotalINR?: number;
  cabinMultiplier: number;
  reduceMotion: boolean;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatDateKey(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function FareCalendarPicker({
  label = 'Departure',
  value,
  onChange,
  origin,
  destination,
  availableFaresByDate,
  reduceMotion,
}: FareCalendarPickerProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const selectedDate = useMemo(() => {
    const parsed = value.match(/^\d{4}-\d{2}-\d{2}$/) ? new Date(`${value}T00:00:00`) : new Date();
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }, [value]);

  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());

  useEffect(() => {
    setViewYear(selectedDate.getFullYear());
    setViewMonth(selectedDate.getMonth());
  }, [selectedDate]);

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const allAvailableKeys = useMemo(
    () => Object.keys(availableFaresByDate ?? {}).sort(),
    [availableFaresByDate]
  );

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startPad = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const list: Array<{
      dateKey: string;
      day: number;
      isPast: boolean;
      fareInfo?: AvailableDateFare;
    } | null> = [];

    for (let i = 0; i < startPad; i++) list.push(null);

    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(viewYear, viewMonth, d);
      const isPast = dt < today;
      const key = formatDateKey(viewYear, viewMonth, d);
      const fareInfo = !isPast ? availableFaresByDate?.[key] : undefined;
      list.push({ dateKey: key, day: d, isPast, fareInfo });
    }
    return list;
  }, [viewYear, viewMonth, today, availableFaresByDate]);

  const { minFare, maxFare, monthBookableCount } = useMemo(() => {
    const fares = cells
      .filter((c): c is NonNullable<typeof c> => Boolean(c?.fareInfo))
      .map((c) => c.fareInfo!.minFareINR);
    if (fares.length === 0) return { minFare: 0, maxFare: 0, monthBookableCount: 0 };
    return { minFare: Math.min(...fares), maxFare: Math.max(...fares), monthBookableCount: fares.length };
  }, [cells]);

  function shiftMonth(delta: number) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  function jumpToFirstAvailable() {
    const firstKey = allAvailableKeys[0];
    if (!firstKey) return;
    const dt = new Date(`${firstKey}T00:00:00`);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
    onChange(firstKey);
    setOpen(false);
  }

  const displayLabel = selectedDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div style={{ position: 'relative' }}>
      <label className="field-label">{label}</label>
      <button
        type="button"
        className="input"
        onClick={() => setOpen((o) => !o)}
        style={{
          height: 44,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          cursor: 'pointer',
          textAlign: 'left',
          whiteSpace: 'nowrap',
          background: '#FFFFFF',
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <span>{displayLabel}</span>
        <CalendarDays size={15} color="var(--accent)" style={{ flexShrink: 0 }} />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Departure date and fare calendar"
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reduceMotion ? undefined : { opacity: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: 9999,
                  display: 'grid',
                  placeItems: 'center',
                  padding: 16,
                  background: 'rgba(10, 22, 20, 0.56)',
                  backdropFilter: 'blur(6px)',
                }}
                onClick={() => setOpen(false)}
              >
                <motion.div
                  initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reduceMotion ? undefined : { opacity: 0, y: 8, scale: 0.97 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    width: '100%',
                    maxWidth: 460,
                    background: '#FFFFFF',
                    border: '1px solid var(--border)',
                    borderRadius: 18,
                    padding: 20,
                    boxShadow: '0 28px 80px rgba(10,22,20,0.34)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                    <div>
                      <h3 style={{ fontSize: 22, color: 'var(--brand)', margin: 0 }}>
                        {MONTHS[viewMonth]} {viewYear}
                      </h3>
                      <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                        {origin} → {destination}{' '}
                        {allAvailableKeys.length > 0
                          ? `· ${allAvailableKeys.length} live flight date${allAvailableKeys.length === 1 ? '' : 's'} synced`
                          : '· No scheduled flights on this route'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                      <button type="button" className="btn-outline" style={{ padding: '5px 7px' }} onClick={() => shiftMonth(-1)} aria-label="Previous month">
                        <ChevronLeft size={15} />
                      </button>
                      <button type="button" className="btn-outline" style={{ padding: '5px 7px' }} onClick={() => shiftMonth(1)} aria-label="Next month">
                        <ChevronRight size={15} />
                      </button>
                      <button type="button" className="btn-outline" style={{ padding: '5px 7px', marginLeft: 4 }} onClick={() => setOpen(false)} aria-label="Close calendar">
                        <X size={15} />
                      </button>
                    </div>
                  </div>

                  {monthBookableCount === 0 && allAvailableKeys.length > 0 && (
                    <div
                      style={{
                        marginBottom: 12,
                        padding: '8px 12px',
                        borderRadius: 10,
                        background: 'var(--accent-soft)',
                        border: '1px solid #DECBA2',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 11.5,
                      }}
                    >
                      <span>No flights scheduled in {MONTHS[viewMonth]}.</span>
                      <button
                        type="button"
                        onClick={jumpToFirstAvailable}
                        style={{ border: 'none', background: 'var(--brand)', color: '#FFFFFF', borderRadius: 6, padding: '4px 10px', fontSize: 11, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                      >
                        Jump to {allAvailableKeys[0]}
                      </button>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 6 }}>
                    {WEEKDAYS.map((w) => (
                      <div key={w} style={{ textAlign: 'center', fontSize: 10, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
                        {w}
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 5 }}>
                    {cells.map((c, idx) => {
                      if (!c) return <div key={`empty-${idx}`} />;
                      const isSelected = c.dateKey === value;
                      const available = Boolean(c.fareInfo);
                      const fareINR = c.fareInfo?.minFareINR;
                      const isLowest = Boolean(fareINR && minFare && fareINR <= minFare * 1.03);
                      const isHigh = Boolean(fareINR && maxFare && fareINR >= maxFare * 0.94 && maxFare > minFare);

                      return (
                        <motion.button
                          key={c.dateKey}
                          type="button"
                          disabled={c.isPast || !available}
                          title={
                            c.isPast
                              ? 'Past date'
                              : available
                                ? `${c.dateKey} · ₹${fareINR!.toLocaleString('en-IN')}${c.fareInfo!.stops > 0 ? ` (via ${c.fareInfo!.viaHub})` : ' (Nonstop)'}`
                                : `No flight scheduled on ${c.dateKey}`
                          }
                          whileHover={c.isPast || !available || reduceMotion ? undefined : { scale: 1.06 }}
                          whileTap={c.isPast || !available || reduceMotion ? undefined : { scale: 0.96 }}
                          onClick={() => {
                            onChange(c.dateKey);
                            setOpen(false);
                          }}
                          style={{
                            borderRadius: 10,
                            padding: '7px 2px',
                            minHeight: 50,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 2,
                            cursor: c.isPast || !available ? 'not-allowed' : 'pointer',
                            border: isSelected
                              ? '1.5px solid var(--brand)'
                              : isLowest
                                ? '1px solid #96C8AF'
                                : '1px solid var(--border)',
                            background: isSelected
                              ? 'var(--brand)'
                              : !available || c.isPast
                                ? 'var(--bg-subtle)'
                                : isLowest
                                  ? 'var(--success-bg)'
                                  : '#FFFFFF',
                            color: isSelected
                              ? '#FFFFFF'
                              : !available || c.isPast
                                ? '#A5B0AE'
                                : 'var(--ink-primary)',
                            opacity: c.isPast ? 0.45 : available ? 1 : 0.65,
                          }}
                        >
                          <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1 }}>{c.day}</span>
                          <span
                            style={{
                              fontSize: 9,
                              fontWeight: 700,
                              lineHeight: 1,
                              color: isSelected
                                ? '#E5CFA0'
                                : !available || c.isPast
                                  ? '#B5AEBC'
                                  : isLowest
                                    ? 'var(--success)'
                                    : isHigh
                                      ? 'var(--accent)'
                                      : 'var(--ink-secondary)',
                            }}
                          >
                            {fareINR ? `₹${(fareINR / 1000).toFixed(1)}k` : '—'}
                          </span>
                          {available && c.fareInfo!.stops > 0 && (
                            <span style={{ fontSize: 7.5, lineHeight: 1, color: isSelected ? '#F5DFAA' : 'var(--accent)', fontWeight: 700 }}>
                              via {c.fareInfo!.viaHub}
                            </span>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)', fontSize: 11, color: 'var(--ink-muted)', flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 10 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ width: 9, height: 9, borderRadius: 3, background: 'var(--success-bg)', border: '1px solid #96C8AF' }} /> Scheduled
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ width: 9, height: 9, borderRadius: 3, background: 'var(--bg-subtle)', border: '1px solid var(--border)' }} /> Unscheduled
                      </span>
                    </div>
                    {minFare > 0 && <span>From <strong style={{ color: 'var(--success)' }}>₹{minFare.toLocaleString('en-IN')}</strong></span>}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
