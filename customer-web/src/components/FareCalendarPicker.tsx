import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface FareCalendarPickerProps {
  label?: string;
  value: string; // YYYY-MM-DD
  onChange: (dateStr: string) => void;
  origin: string;
  destination: string;
  baseLiveTotalINR?: number; // Defined ONLY when backend actually operates this route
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

function estimateDayFare(baseINR: number, targetDate: Date, today: Date): number {
  const daysOut = Math.max(0, Math.round((targetDate.getTime() - today.getTime()) / 86_400_000));
  const dow = targetDate.getDay();
  // Real-airline curve: closer dates & weekends cost more, mid-week far out costs less
  const leadFactor = daysOut <= 3 ? 1.28 : daysOut <= 7 ? 1.14 : daysOut <= 21 ? 1.0 : daysOut <= 45 ? 0.92 : 0.88;
  const weekendFactor = dow === 5 || dow === 6 || dow === 0 ? 1.12 : dow === 2 || dow === 3 ? 0.94 : 1.0;
  const wave = 1 + Math.sin(targetDate.getDate() * 0.7 + targetDate.getMonth()) * 0.04;
  return Math.round((baseINR * leadFactor * weekendFactor * wave) / 50) * 50;
}

export function FareCalendarPicker({
  label = 'Departure',
  value,
  onChange,
  origin,
  destination,
  baseLiveTotalINR,
  cabinMultiplier,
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

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startPad = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const list: Array<{
      dateKey: string;
      day: number;
      isPast: boolean;
      fareINR?: number;
    } | null> = [];

    for (let i = 0; i < startPad; i++) list.push(null);

    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(viewYear, viewMonth, d);
      const isPast = dt < today;
      const fareINR =
        !isPast && typeof baseLiveTotalINR === 'number' && baseLiveTotalINR > 0
          ? estimateDayFare(baseLiveTotalINR * cabinMultiplier, dt, today)
          : undefined;
      list.push({ dateKey: formatDateKey(viewYear, viewMonth, d), day: d, isPast, fareINR });
    }
    return list;
  }, [viewYear, viewMonth, today, baseLiveTotalINR, cabinMultiplier]);

  const { minFare, maxFare } = useMemo(() => {
    const fares = cells.filter((c): c is NonNullable<typeof c> => Boolean(c?.fareINR)).map((c) => c.fareINR!);
    if (fares.length === 0) return { minFare: 0, maxFare: 0 };
    return { minFare: Math.min(...fares), maxFare: Math.max(...fares) };
  }, [cells]);

  function shiftMonth(delta: number) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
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
                  background: 'rgba(22, 12, 26, 0.52)',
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
                    boxShadow: '0 28px 80px rgba(22,12,26,0.34)',
                  }}
                >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div>
                  <h3 style={{ fontSize: 22, color: 'var(--brand)' }}>
                    {MONTHS[viewMonth]} {viewYear}
                  </h3>
                  <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                    {origin} → {destination}{' '}
                    {baseLiveTotalINR ? '· Estimated fares from live base' : '· No scheduled flights on this route'}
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
                  const isLowest = Boolean(c.fareINR && minFare && c.fareINR <= minFare * 1.03);
                  const isHigh = Boolean(c.fareINR && maxFare && c.fareINR >= maxFare * 0.94 && maxFare > minFare);

                  return (
                    <motion.button
                      key={c.dateKey}
                      type="button"
                      disabled={c.isPast}
                      whileHover={c.isPast || reduceMotion ? undefined : { scale: 1.06 }}
                      whileTap={c.isPast || reduceMotion ? undefined : { scale: 0.96 }}
                      onClick={() => {
                        onChange(c.dateKey);
                        setOpen(false);
                      }}
                      style={{
                        borderRadius: 10,
                        padding: '7px 2px',
                        minHeight: 48,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 2,
                        cursor: c.isPast ? 'not-allowed' : 'pointer',
                        border: isSelected
                          ? '1.5px solid var(--brand)'
                          : isLowest
                          ? '1px solid #96C8AF'
                          : '1px solid var(--border)',
                        background: isSelected
                          ? 'var(--brand)'
                          : c.isPast
                          ? 'var(--bg-subtle)'
                          : isLowest
                          ? 'var(--success-bg)'
                          : '#FFFFFF',
                        color: isSelected
                          ? '#FFFFFF'
                          : c.isPast
                          ? '#B5AEBC'
                          : 'var(--ink-primary)',
                        opacity: c.isPast ? 0.6 : 1,
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1 }}>{c.day}</span>
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 600,
                          lineHeight: 1,
                          color: isSelected
                            ? '#E5CFA0'
                            : c.isPast
                            ? 'transparent'
                            : isLowest
                            ? 'var(--success)'
                            : isHigh
                            ? 'var(--accent)'
                            : 'var(--ink-muted)',
                        }}
                      >
                        {c.fareINR ? `₹${(c.fareINR / 1000).toFixed(1)}k` : '—'}
                      </span>
                    </motion.button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)', fontSize: 11, color: 'var(--ink-muted)' }}>
                <div style={{ display: 'flex', gap: 12 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ width: 9, height: 9, borderRadius: 3, background: 'var(--success-bg)', border: '1px solid #96C8AF' }} /> Lowest
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ width: 9, height: 9, borderRadius: 3, background: 'var(--brand)' }} /> Selected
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
