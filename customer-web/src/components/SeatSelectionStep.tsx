import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Armchair, Box, Check, Eye, Layers, Sparkles } from 'lucide-react';
import type { FareClass } from '../data/catalog';

export interface SeatSegmentSpec {
  id: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  aircraftModel: string;
}

interface SeatSelectionStepProps {
  cabinClass: FareClass;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  aircraftModel?: string;
  segments?: SeatSegmentSpec[];
  segmentSeats?: Record<string, string>;
  onSelectSegmentSeat?: (segmentId: string, seat: string) => void;
  selectedSeat: string;
  onSelectSeat: (seat: string) => void;
  onOpen3DCabin: () => void;
  onBack: () => void;
  onContinue: () => void;
  backLabel?: string;
  continueLabel?: string;
}

interface RowSpec {
  row: number;
  groups: string[][];
  extraLegroom?: boolean;
}

type SeatFilter = 'ALL' | 'WINDOW' | 'AISLE' | 'EXTRA';

function isNarrowBody(model?: string): boolean {
  const m = (model || '').toUpperCase();
  return m.includes('A320') || m.includes('A321') || m.includes('B737');
}

function buildRowsForAircraft(cabinClass: FareClass, aircraftModel?: string): RowSpec[] {
  const narrow = isNarrowBody(aircraftModel);
  if (cabinClass === 'BUSINESS') {
    if (narrow) {
      return [1, 2, 3].map((row) => ({ row, groups: [['A', 'C'], ['D', 'F']], extraLegroom: row === 1 }));
    }
    return [1, 2, 3, 4].map((row) => ({ row, groups: [['A'], ['E', 'F'], ['K']], extraLegroom: row === 1 }));
  }
  if (cabinClass === 'PREMIUM_ECONOMY') {
    if (narrow) {
      return [6, 7, 8].map((row) => ({ row, groups: [['A', 'C'], ['D', 'F']], extraLegroom: row === 6 }));
    }
    return [10, 11, 12, 13, 14].map((row) => ({
      row,
      groups: [['A', 'C'], ['D', 'G'], ['H', 'K']],
      extraLegroom: row === 10,
    }));
  }
  if (narrow) {
    return [12, 13, 14, 15, 16, 17, 18].map((row) => ({
      row,
      groups: [['A', 'B', 'C'], ['D', 'E', 'F']],
      extraLegroom: row === 12 || row === 16,
    }));
  }
  return [20, 21, 22, 23, 24, 25, 26, 27].map((row) => ({
    row,
    groups: [['A', 'B', 'C'], ['D', 'E', 'G'], ['H', 'J', 'K']],
    extraLegroom: row === 20,
  }));
}

function defaultSeatFor(cabinClass: FareClass, aircraftModel?: string): string {
  const narrow = isNarrowBody(aircraftModel);
  if (cabinClass === 'BUSINESS') return narrow ? '1A' : '2K';
  if (cabinClass === 'PREMIUM_ECONOMY') return narrow ? '6A' : '11H';
  return narrow ? '12A' : '21A';
}

const PROTECTED_DEFAULT_SEATS = new Set(['1A', '2K', '6A', '11H', '12A', '21A']);

function deterministicOccupied(flightNumber: string, seatCode: string): boolean {
  if (PROTECTED_DEFAULT_SEATS.has(seatCode)) return false;
  let h = 0;
  const s = `${flightNumber}:${seatCode}`;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 7 === 0;
}

function seatPositionTag(letter: string, cabinClass: FareClass, narrow: boolean): 'Window' | 'Aisle' | 'Middle' {
  if (letter === 'A' || letter === 'K' || (narrow && letter === 'F')) return 'Window';
  if (!narrow && cabinClass === 'ECONOMY' && (letter === 'B' || letter === 'E' || letter === 'J')) return 'Middle';
  if (narrow && cabinClass === 'ECONOMY' && (letter === 'B' || letter === 'E')) return 'Middle';
  return 'Aisle';
}

const CABIN_SPECS: Record<
  FareClass,
  { title: string; pitch: string; width: string; recline: string; power: string; ife: string; layoutWide: string; layoutNarrow: string }
> = {
  BUSINESS: {
    title: 'Royal Business Suite',
    pitch: '81 in (lie-flat)',
    width: '21.5 in',
    recline: '180° flat bed',
    power: 'AC + USB-C + Wireless',
    ife: '24" 4K Cinema',
    layoutWide: '1-2-1 Open Suites',
    layoutNarrow: '2-2 Club',
  },
  PREMIUM_ECONOMY: {
    title: 'Premium Economy',
    pitch: '42.5 in',
    width: '19.5 in',
    recline: '8 in cradle + calf rest',
    power: 'Universal AC + USB-C',
    ife: '13.3" 4K Touch',
    layoutWide: '2-2-2 Signature',
    layoutNarrow: '2-2 Extra Space',
  },
  ECONOMY: {
    title: 'Flagship Economy',
    pitch: '34 in',
    width: '17.5 in',
    recline: '6 in ergonomic',
    power: 'USB-C fast charge',
    ife: '12.1" HD Touch',
    layoutWide: '3-3-3 Widebody',
    layoutNarrow: '3-3 Narrowbody',
  },
};

/**
 * Sculpted curved 3D-shaded inline SVG aircraft seat model.
 * Renders cleanly in <1ms with zero WebGL overhead!
 */
function CurvedSeatSvg({
  code,
  cabinClass,
  state,
  large = false,
}: {
  code: string;
  cabinClass: FareClass;
  state: 'available' | 'selected' | 'extra' | 'occupied';
  large?: boolean;
}) {
  const palette =
    state === 'selected'
      ? { shell: '#0A2E2A', cushion: '#165249', headrest: '#C8A96A', arm: '#07211E', text: '#FFFFFF', rim: '#DFC285' }
      : state === 'occupied'
        ? { shell: '#CBD5E1', cushion: '#B6C2D1', headrest: '#94A3B8', arm: '#94A3B8', text: '#64748B', rim: '#94A3B8' }
        : state === 'extra'
          ? { shell: '#EFE4CC', cushion: '#E5D3AD', headrest: '#8C6C3A', arm: '#BFA06B', text: '#24303B', rim: '#C8A96A' }
          : cabinClass === 'BUSINESS'
            ? { shell: '#EAE2D4', cushion: '#DCCFB8', headrest: '#54463B', arm: '#6E5A47', text: '#1E293B', rim: '#C8A96A' }
            : cabinClass === 'PREMIUM_ECONOMY'
              ? { shell: '#DDD8D0', cushion: '#344463', headrest: '#473D38', arm: '#8C857A', text: '#FFFFFF', rim: '#C9957B' }
              : { shell: '#EBE6DD', cushion: '#3E5470', headrest: '#4C403A', arm: '#64748B', text: '#FFFFFF', rim: '#94A3B8' };

  const w = large ? 124 : cabinClass === 'BUSINESS' ? 56 : cabinClass === 'PREMIUM_ECONOMY' ? 46 : 38;
  const h = large ? 142 : cabinClass === 'BUSINESS' ? 62 : cabinClass === 'PREMIUM_ECONOMY' ? 52 : 44;

  return (
    <svg width={w} height={h} viewBox="0 0 64 72" aria-hidden="true" style={{ display: 'block' }}>
      <defs>
        <linearGradient id={`sh-${code}-${state}-${large ? 'l' : 's'}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.22" />
        </linearGradient>
      </defs>
      {/* Subtle contact shadow */}
      <ellipse cx="32" cy="67" rx="22" ry="3.6" fill="rgba(15,23,42,0.22)" />
      {/* Curved outer wrap-around seat shell */}
      <path
        d={
          cabinClass === 'BUSINESS'
            ? 'M10 18 Q10 4 32 4 Q54 4 54 18 L56 54 Q56 64 46 64 L18 64 Q8 64 8 54 Z'
            : 'M13 18 Q13 7 32 7 Q51 7 51 18 L52 54 Q52 63 44 63 L20 63 Q12 63 12 54 Z'
        }
        fill={palette.shell}
        stroke={palette.rim}
        strokeWidth={state === 'selected' ? 2.4 : 1.5}
      />
      {/* Sculpted curved seat cushion & thigh lip */}
      <path
        d="M15 32 Q32 28 49 32 L50 53 Q32 60 14 53 Z"
        fill={palette.cushion}
      />
      <path
        d="M15 32 Q32 28 49 32 L50 53 Q32 60 14 53 Z"
        fill={`url(#sh-${code}-${state}-${large ? 'l' : 's'})`}
      />
      {/* Subtle contoured side bolsters */}
      <path
        d="M16 33 Q19 43 16 53 M48 33 Q45 43 48 53"
        stroke={palette.rim}
        strokeWidth="0.85"
        strokeOpacity="0.55"
        fill="none"
      />
      {/* Ergonomic curved winged headrest */}
      <path
        d="M17 17 Q17 10 32 10 Q47 10 47 17 L45 26 Q32 30 19 26 Z"
        fill={palette.headrest}
        stroke={palette.rim}
        strokeWidth="0.9"
      />
      {/* Soft top headrest highlight curve */}
      <path
        d="M21 15 Q32 12 43 15"
        stroke="#FFFFFF"
        strokeWidth="0.9"
        strokeOpacity="0.35"
        fill="none"
      />
      {/* Curved twin armrests */}
      <rect x="6.5" y="30" width="7" height="27" rx="3.5" fill={palette.arm} />
      <rect x="50.5" y="30" width="7" height="27" rx="3.5" fill={palette.arm} />
      {/* Seat ottoman / leg rest hint */}
      {cabinClass !== 'ECONOMY' && (
        <rect x="18" y="56" width="28" height="5" rx="2.5" fill={palette.rim} opacity="0.65" />
      )}
      {/* Crisp seat code label */}
      <text
        x="32"
        y="46"
        textAnchor="middle"
        fontSize={large ? 11 : 12}
        fontWeight="700"
        fill={palette.text}
        style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
      >
        {state === 'selected' ? `✓${code}` : code}
      </text>
    </svg>
  );
}

export function SeatSelectionStep({
  cabinClass,
  flightNumber,
  originIata,
  destinationIata,
  aircraftModel,
  segments,
  segmentSeats,
  onSelectSegmentSeat,
  selectedSeat,
  onSelectSeat,
  onOpen3DCabin,
  onBack,
  onContinue,
  backLabel = '← Back to Passenger Details',
  continueLabel = 'Continue to Review & Pay →',
}: SeatSelectionStepProps) {
  const segList: SeatSegmentSpec[] =
    segments && segments.length > 0
      ? segments
      : [{ id: flightNumber, flightNumber, originIata, destinationIata, aircraftModel: aircraftModel || 'B787-9' }];

  const [activeSegIdx, setActiveSegIdx] = useState(0);
  const [view3D, setView3D] = useState(true);
  const [filter, setFilter] = useState<SeatFilter>('ALL');

  const currentSeg = segList[Math.min(activeSegIdx, segList.length - 1)];
  const narrow = isNarrowBody(currentSeg.aircraftModel);
  const rows = useMemo(
    () => buildRowsForAircraft(cabinClass, currentSeg.aircraftModel),
    [cabinClass, currentSeg.aircraftModel]
  );
  const spec = CABIN_SPECS[cabinClass];
  const layoutLabel = narrow ? spec.layoutNarrow : spec.layoutWide;

  const fallbackSeat = defaultSeatFor(cabinClass, currentSeg.aircraftModel);
  const activeSeat =
    (segmentSeats && segmentSeats[currentSeg.id]) ||
    (activeSegIdx === 0 ? selectedSeat : '') ||
    fallbackSeat;

  const activeLetter = activeSeat.replace(/\d+/g, '');
  const activeRowNum = Number(activeSeat.replace(/\D+/g, ''));
  const activeRowSpec = rows.find((r) => r.row === activeRowNum);
  const activePos = seatPositionTag(activeLetter, cabinClass, narrow);

  const pickSeat = (code: string) => {
    if (onSelectSegmentSeat) onSelectSegmentSeat(currentSeg.id, code);
    if (activeSegIdx === 0) onSelectSeat(code);
  };

  const handleContinue = () => {
    if (onSelectSegmentSeat) onSelectSegmentSeat(currentSeg.id, activeSeat);
    if (activeSegIdx === 0 || !selectedSeat) onSelectSeat(activeSeat);
    if (activeSegIdx < segList.length - 1) {
      setActiveSegIdx((i) => i + 1);
      return;
    }
    onContinue();
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 26, margin: 0 }}>
            Select Your Seat · {currentSeg.flightNumber} ({currentSeg.originIata} → {currentSeg.destinationIata})
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ink-secondary)' }}>
            {currentSeg.aircraftModel} · <strong>{layoutLabel}</strong> · {spec.title}
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className={view3D ? 'btn-primary' : 'btn-outline'}
            style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={() => setView3D((v) => !v)}
          >
            {view3D ? <Box size={13} /> : <Layers size={13} />}
            {view3D ? '3D Tilt View' : 'Flat Map'}
          </button>
          <button
            type="button"
            className="btn-outline"
            style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={onOpen3DCabin}
          >
            <Eye size={13} /> Tour Full 3D Cabin
          </button>
        </div>
      </div>

      {/* Multi-leg segment switcher (so EVERY leg of 1-stop & Round Trip supports 3D seat selection!) */}
      {segList.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {segList.map((seg, idx) => {
            const legSeat = (segmentSeats && segmentSeats[seg.id]) || (idx === 0 ? selectedSeat : '');
            return (
              <button
                key={seg.id}
                type="button"
                className={idx === activeSegIdx ? 'btn-primary' : 'btn-outline'}
                style={{ fontSize: 12, padding: '7px 14px' }}
                onClick={() => setActiveSegIdx(idx)}
              >
                Leg {idx + 1}: {seg.flightNumber} ({seg.originIata}→{seg.destinationIata}) {legSeat ? `· Seat ${legSeat}` : ''}
              </button>
            );
          })}
        </div>
      )}

      {/* Filter Chips */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(['ALL', 'WINDOW', 'AISLE', 'EXTRA'] as SeatFilter[]).map((fk) => (
            <button
              key={fk}
              type="button"
              onClick={() => setFilter(fk)}
              className="pill"
              style={{
                cursor: 'pointer',
                background: filter === fk ? 'var(--brand)' : 'var(--bg-subtle)',
                color: filter === fk ? '#FFFFFF' : 'var(--ink-secondary)',
                borderColor: filter === fk ? 'var(--brand)' : 'var(--border)',
              }}
            >
              {fk === 'ALL' ? 'All Seats' : fk === 'EXTRA' ? 'Extra Legroom' : fk === 'WINDOW' ? 'Window' : 'Aisle'}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 11.5, color: 'var(--ink-secondary)' }}>
          <span>● Selected</span>
          <span style={{ color: '#9A7638' }}>● Extra Legroom</span>
          <span style={{ color: '#64748B' }}>● Occupied</span>
        </div>
      </div>

      {/* Main Split: Contoured Fuselage Map + Live Enlarged Curved Seat Preview Card */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'start' }}>
        <div
          style={{
            flex: '1 1 480px',
            minWidth: 0,
            overflowX: 'auto',
            padding: view3D ? '24px 14px 34px' : '16px',
            borderRadius: 20,
            background: 'radial-gradient(circle at 50% 0%, #F5F1E8 0%, #E6DFD2 100%)',
            border: '1px solid var(--border)',
            perspective: view3D ? '1050px' : undefined,
          }}
        >
          <div
            style={{
              maxWidth: narrow ? 440 : 620,
              margin: '0 auto',
              padding: '28px 26px 26px',
              borderRadius: '150px 150px 30px 30px',
              background: 'linear-gradient(180deg, #FFFFFF 0%, #F4F1EB 100%)',
              border: '2px solid #D6CCC0',
              boxShadow: view3D
                ? '0 32px 54px -22px rgba(15, 28, 36, 0.34), inset 0 2px 0 rgba(255,255,255,0.95)'
                : '0 8px 24px rgba(15, 28, 36, 0.08)',
              transform: view3D ? 'rotateX(16deg)' : 'none',
              transformStyle: 'preserve-3d',
              transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
              position: 'relative',
              display: 'grid',
              gap: 10,
            }}
          >
            {/* Glowing Oval Cabin Windows along left & right fuselage walls */}
            {rows.map((r, ri) => (
              <div
                key={`win-${r.row}`}
                style={{
                  position: 'absolute',
                  left: 10,
                  right: 10,
                  top: 118 + ri * (cabinClass === 'BUSINESS' ? 72 : 58),
                  display: 'flex',
                  justifyContent: 'space-between',
                  pointerEvents: 'none',
                }}
              >
                <span style={{ width: 8, height: 22, borderRadius: 99, background: 'linear-gradient(180deg, #6BA8DE, #EAF4FF)', border: '1px solid #C8C1B4' }} />
                <span style={{ width: 8, height: 22, borderRadius: 99, background: 'linear-gradient(180deg, #6BA8DE, #EAF4FF)', border: '1px solid #C8C1B4' }} />
              </div>
            ))}

            <div style={{ textAlign: 'center', display: 'grid', gap: 6, paddingBottom: 8, borderBottom: '1px dashed #D8CFC0' }}>
              <svg width="110" height="18" viewBox="0 0 110 18" style={{ margin: '0 auto' }} aria-hidden="true">
                <path d="M12 16 Q55 -4 98 16" fill="none" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M26 14 Q40 6 52 6 L52 14 Z M58 6 Q70 6 84 14 L58 14 Z" fill="#CBD5E1" opacity="0.65" />
              </svg>
              <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.2em', color: '#64748B', textTransform: 'uppercase' }}>
                ▲ Front of Aircraft · {currentSeg.aircraftModel}
              </div>
              {rows[0] && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: narrow ? 28 : cabinClass === 'BUSINESS' ? 24 : 18,
                    fontSize: 10,
                    fontWeight: 700,
                    color: '#94A3B8',
                  }}
                >
                  {rows[0].groups.map((grp, gIdx) => (
                    <div key={`hdr-${gIdx}`} style={{ display: 'flex', gap: cabinClass === 'BUSINESS' ? 10 : 5, alignItems: 'center' }}>
                      {grp.map((letter) => {
                        const w = cabinClass === 'BUSINESS' ? 56 : cabinClass === 'PREMIUM_ECONOMY' ? 46 : 38;
                        return (
                          <span key={`hl-${letter}`} style={{ width: w, textAlign: 'center' }}>
                            {letter}
                          </span>
                        );
                      })}
                      {gIdx === 0 && <span style={{ minWidth: 16 }} />}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {rows.map((rowSpec) => (
              <div
                key={rowSpec.row}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: narrow ? 28 : cabinClass === 'BUSINESS' ? 24 : 18,
                }}
              >
                {rowSpec.groups.map((group, gIdx) => (
                  <div key={gIdx} style={{ display: 'flex', gap: cabinClass === 'BUSINESS' ? 10 : 5, alignItems: 'center' }}>
                    {group.map((letter) => {
                      const code = `${rowSpec.row}${letter}`;
                      const isOccupied = code !== activeSeat && deterministicOccupied(currentSeg.flightNumber, code);
                      const isSelected = code === activeSeat;
                      const pos = seatPositionTag(letter, cabinClass, narrow);
                      const dimmed =
                        (filter === 'WINDOW' && pos !== 'Window') ||
                        (filter === 'AISLE' && pos !== 'Aisle') ||
                        (filter === 'EXTRA' && !rowSpec.extraLegroom);

                      const state = isSelected ? 'selected' : isOccupied ? 'occupied' : rowSpec.extraLegroom ? 'extra' : 'available';

                      return (
                        <motion.button
                          key={code}
                          type="button"
                          disabled={isOccupied}
                          onClick={() => pickSeat(code)}
                          whileHover={isOccupied ? undefined : { y: -5, scale: 1.08 }}
                          whileTap={isOccupied ? undefined : { scale: 0.95 }}
                          aria-label={`Seat ${code} ${pos}`}
                          aria-pressed={isSelected}
                          title={`${code} · ${pos}${rowSpec.extraLegroom ? ' · Extra Legroom' : ''}${isOccupied ? ' (Occupied)' : ''}`}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                            cursor: isOccupied ? 'not-allowed' : 'pointer',
                            opacity: dimmed ? 0.25 : 1,
                            transition: 'opacity 0.2s',
                          }}
                        >
                          <CurvedSeatSvg code={code} cabinClass={cabinClass} state={state} />
                        </motion.button>
                      );
                    })}
                    {gIdx === 0 && (
                      <span style={{ fontSize: 10, fontWeight: 700, color: '#94A3B8', minWidth: 22, textAlign: 'center', marginLeft: 8 }}>
                        {rowSpec.row}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* Enlarged Curved Seat Model Preview Card */}
        <aside
          style={{
            flex: '1 1 250px',
            maxWidth: 340,
            padding: 20,
            borderRadius: 16,
            background: 'linear-gradient(160deg, #0A2E2A 0%, #103A35 100%)',
            color: '#F5EFE2',
            border: '1px solid rgba(200, 169, 106, 0.45)',
            display: 'grid',
            gap: 14,
            justifyItems: 'center',
            textAlign: 'center',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700, color: '#DFC285', letterSpacing: '0.14em', textTransform: 'uppercase' }}>
            <Sparkles size={12} /> Selected Seat Model
          </div>

          <motion.div
            key={activeSeat}
            initial={{ scale: 0.9, y: 6, opacity: 0.7 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 20 }}
          >
            <CurvedSeatSvg code={activeSeat} cabinClass={cabinClass} state="selected" large />
          </motion.div>

          <div>
            <div style={{ fontSize: 22, fontWeight: 700, color: '#FFFFFF' }}>
              Seat {activeSeat} · {activePos}
            </div>
            <div style={{ fontSize: 12, color: '#A6D1CA', marginTop: 2 }}>
              {activeRowSpec?.extraLegroom ? 'Extra Legroom Front Row' : spec.title}
            </div>
          </div>

          <div style={{ width: '100%', display: 'grid', gap: 7, textAlign: 'left', fontSize: 12, borderTop: '1px solid rgba(200,169,106,0.28)', paddingTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#9FC6C0' }}>Pitch</span><strong>{spec.pitch}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#9FC6C0' }}>Seat Width</span><strong>{spec.width}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#9FC6C0' }}>Recline</span><strong>{spec.recline}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#9FC6C0' }}>Power</span><strong>{spec.power}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#9FC6C0' }}>Display</span><strong>{spec.ife}</strong></div>
          </div>

          <div style={{ width: '100%', fontSize: 12, color: '#DFC285', fontWeight: 700, padding: '8px 12px', borderRadius: 10, background: 'rgba(200,169,106,0.14)', border: '1px solid rgba(200,169,106,0.38)' }}>
            <Check size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} /> Included with your fare
          </div>
        </aside>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingTop: 6 }}>
        <button type="button" className="btn-outline" onClick={onBack}>
          {backLabel}
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="pill pill-success">
            <Armchair size={13} /> Seat {activeSeat} ready
          </span>
          <button type="button" className="btn-primary" onClick={handleContinue}>
            {activeSegIdx < segList.length - 1 ? `Next Flight (${segList[activeSegIdx + 1].flightNumber}) →` : continueLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
