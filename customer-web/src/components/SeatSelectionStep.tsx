import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Armchair, Box, Check, Eye, Layers } from 'lucide-react';
import type { FareClass } from '../data/catalog';

interface SeatSelectionStepProps {
  cabinClass: FareClass;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  selectedSeat: string;
  onSelectSeat: (seat: string) => void;
  onOpen3DCabin: () => void;
  onBack: () => void;
  onContinue: () => void;
}

interface RowSpec {
  row: number;
  groups: string[][];
  extraLegroom?: boolean;
}

function buildRowsForCabin(cabinClass: FareClass): RowSpec[] {
  if (cabinClass === 'BUSINESS') {
    return [1, 2, 3, 4].map((row) => ({
      row,
      groups: [['A'], ['E', 'F'], ['K']],
      extraLegroom: row === 1,
    }));
  }
  if (cabinClass === 'PREMIUM_ECONOMY') {
    return [10, 11, 12, 13, 14].map((row) => ({
      row,
      groups: [['A', 'C'], ['D', 'G'], ['H', 'K']],
      extraLegroom: row === 10,
    }));
  }
  return [20, 21, 22, 23, 24, 25, 26, 27].map((row) => ({
    row,
    groups: [['A', 'B', 'C'], ['D', 'E', 'G'], ['H', 'J', 'K']],
    extraLegroom: row === 20,
  }));
}

function deterministicOccupied(flightNumber: string, seatCode: string): boolean {
  let h = 0;
  const s = `${flightNumber}:${seatCode}`;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 7 === 0;
}

function seatPositionTag(letter: string, cabinClass: FareClass): string {
  if (letter === 'A' || letter === 'K') return 'Window';
  if (cabinClass === 'ECONOMY' && (letter === 'B' || letter === 'E' || letter === 'J')) return 'Middle';
  return 'Aisle';
}

export function SeatSelectionStep({
  cabinClass,
  flightNumber,
  originIata,
  destinationIata,
  selectedSeat,
  onSelectSeat,
  onOpen3DCabin,
  onBack,
  onContinue,
}: SeatSelectionStepProps) {
  const [view3D, setView3D] = useState(true);
  const rows = useMemo(() => buildRowsForCabin(cabinClass), [cabinClass]);

  const layoutLabel =
    cabinClass === 'BUSINESS'
      ? '1-2-1 Open Suites · 81" Pitch'
      : cabinClass === 'PREMIUM_ECONOMY'
        ? '2-2-2 Signature · 42.5" Pitch'
        : '3-3-3 Widebody · 34" Pitch';

  const activeSeat = selectedSeat || (cabinClass === 'BUSINESS' ? '2K' : cabinClass === 'PREMIUM_ECONOMY' ? '11H' : '21A');
  const activeLetter = activeSeat.replace(/\d+/g, '');
  const activeRow = Number(activeSeat.replace(/\D+/g, ''));
  const activeSpec = rows.find((r) => r.row === activeRow);

  const handleContinue = () => {
    if (!selectedSeat) onSelectSeat(activeSeat);
    onContinue();
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 26, margin: 0 }}>
            3D Seat Selection · {flightNumber} ({originIata} → {destinationIata})
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ink-secondary)' }}>
            Boeing 787-9 Dreamliner · <strong>{layoutLabel}</strong>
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
            {view3D ? '3D Perspective' : 'Top-Down Map'}
          </button>
          <button
            type="button"
            className="btn-outline"
            style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={onOpen3DCabin}
          >
            <Eye size={13} /> Tour Inside 3D Cabin
          </button>
        </div>
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12, color: 'var(--ink-secondary)', alignItems: 'center' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 14, height: 14, borderRadius: 4, background: '#EDF2F7', border: '1px solid #94A3B8', display: 'inline-block' }} /> Available
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 14, height: 14, borderRadius: 4, background: 'var(--brand)', display: 'inline-block' }} /> Selected ({activeSeat})
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 14, height: 14, borderRadius: 4, background: '#F6E8C8', border: '1px solid #C8A96A', display: 'inline-block' }} /> Extra Legroom / Front Row
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 14, height: 14, borderRadius: 4, background: '#CBD5E1', opacity: 0.65, display: 'inline-block' }} /> Occupied
        </span>
      </div>

      {/* Contoured Boeing 787-9 Fuselage Cabin Stage */}
      <div
        style={{
          overflowX: 'auto',
          padding: view3D ? '28px 16px 36px' : '16px',
          borderRadius: 18,
          background: 'radial-gradient(circle at 50% 0%, #F4EFE6 0%, #E7E0D3 100%)',
          border: '1px solid var(--border)',
          perspective: view3D ? '1100px' : undefined,
        }}
      >
        <div
          style={{
            maxWidth: cabinClass === 'BUSINESS' ? 560 : 620,
            margin: '0 auto',
            padding: '26px 26px 24px',
            borderRadius: '140px 140px 28px 28px',
            background: 'linear-gradient(180deg, #FFFFFF 0%, #F7F4EE 100%)',
            border: '2px solid #D8CFC0',
            boxShadow: view3D
              ? '0 32px 58px -20px rgba(20, 32, 46, 0.28), inset 0 2px 0 rgba(255,255,255,0.9)'
              : '0 8px 24px rgba(20, 32, 46, 0.08)',
            transform: view3D ? 'rotateX(19deg)' : 'none',
            transformStyle: 'preserve-3d',
            transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
            display: 'grid',
            gap: 12,
          }}
        >
          <div style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, letterSpacing: '0.2em', color: '#64748B', textTransform: 'uppercase', paddingBottom: 6, borderBottom: '1px dashed #D8CFC0' }}>
            ▲ Front of Aircraft (Cockpit) · Twin Aisle 787-9
          </div>

          {rows.map((rowSpec) => (
            <div
              key={rowSpec.row}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: cabinClass === 'BUSINESS' ? 22 : cabinClass === 'PREMIUM_ECONOMY' ? 18 : 14,
              }}
            >
              {rowSpec.groups.map((group, gIdx) => (
                <div key={gIdx} style={{ display: 'flex', gap: cabinClass === 'BUSINESS' ? 10 : 6, alignItems: 'center' }}>
                  {group.map((letter) => {
                    const code = `${rowSpec.row}${letter}`;
                    const isOccupied = code !== activeSeat && deterministicOccupied(flightNumber, code);
                    const isSelected = code === activeSeat;
                    const seatW = cabinClass === 'BUSINESS' ? 62 : cabinClass === 'PREMIUM_ECONOMY' ? 50 : 40;
                    const seatH = cabinClass === 'BUSINESS' ? 54 : cabinClass === 'PREMIUM_ECONOMY' ? 46 : 40;

                    return (
                      <motion.button
                        key={code}
                        type="button"
                        disabled={isOccupied}
                        onClick={() => onSelectSeat(code)}
                        whileHover={isOccupied ? undefined : { y: -4, scale: 1.05 }}
                        whileTap={isOccupied ? undefined : { scale: 0.96 }}
                        title={`${code} · ${seatPositionTag(letter, cabinClass)}${rowSpec.extraLegroom ? ' · Extra Legroom' : ''}${isOccupied ? ' (Occupied)' : ''}`}
                        aria-label={`Seat ${code} ${seatPositionTag(letter, cabinClass)}`}
                        aria-pressed={isSelected}
                        style={{
                          width: seatW,
                          height: seatH,
                          borderRadius: cabinClass === 'BUSINESS' ? 12 : 8,
                          border: isSelected
                            ? '2px solid #C8A96A'
                            : rowSpec.extraLegroom && !isOccupied
                              ? '1.5px solid #C8A96A'
                              : '1px solid #B5C0CE',
                          background: isSelected
                            ? 'linear-gradient(180deg, #14493F 0%, #0A2E2A 100%)'
                            : isOccupied
                              ? '#D1D9E2'
                              : rowSpec.extraLegroom
                                ? '#FAF0D9'
                                : '#EDF2F7',
                          color: isSelected ? '#FFFFFF' : isOccupied ? '#7B8794' : '#1E293B',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: isOccupied ? 'not-allowed' : 'pointer',
                          display: 'grid',
                          placeItems: 'center',
                          boxShadow: isSelected
                            ? '0 8px 18px rgba(10, 46, 42, 0.35)'
                            : isOccupied
                              ? 'none'
                              : '0 3px 0 rgba(100, 116, 139, 0.25)',
                          opacity: isOccupied ? 0.65 : 1,
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                          {isSelected ? <Check size={11} /> : <Armchair size={10} />}
                          {code}
                        </span>
                      </motion.button>
                    );
                  })}
                  {gIdx === 0 && (
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#94A3B8', minWidth: 16, textAlign: 'center' }}>
                      {rowSpec.row}
                    </span>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Selected Seat Summary Bar */}
      <div
        style={{
          padding: '14px 18px',
          borderRadius: 12,
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="pill pill-success" style={{ fontSize: 12 }}>
            <Armchair size={13} /> Seat {activeSeat}
          </span>
          <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
            {seatPositionTag(activeLetter, cabinClass)}
            {activeSpec?.extraLegroom ? ' · Extra Legroom Front Row' : ' · Standard Seat'}
            {' · '}Included with selection
          </span>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn-outline" onClick={onBack}>
            ← Back to Passenger Details
          </button>
          <button type="button" className="btn-primary" onClick={handleContinue}>
            Continue to Review &amp; Pay →
          </button>
        </div>
      </div>
    </div>
  );
}
