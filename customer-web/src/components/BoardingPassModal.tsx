import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { X, Printer, RotateCw, Plane, CheckCircle2, Sparkles, Info } from 'lucide-react';
import { formatAirportDay, formatAirportTime } from '../data/catalog';

interface Props {
  pnr: string;
  passengerName: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  cabinClass: string;
  seatNumber?: string;
  departureUtc?: string;
  arrivalUtc?: string;
  aircraftModel?: string;
  onClose: () => void;
}

export function BoardingPassModal({
  pnr,
  passengerName,
  flightNumber,
  originIata,
  destinationIata,
  cabinClass,
  seatNumber,
  departureUtc,
  arrivalUtc,
  aircraftModel,
  onClose,
}: Props) {
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const seat = seatNumber || (cabinClass === 'BUSINESS' ? '2K' : cabinClass === 'PREMIUM_ECONOMY' ? '11H' : '21A');
  const depDate = departureUtc ? formatAirportDay(departureUtc, originIata) : 'Scheduled';
  const depTime = departureUtc ? formatAirportTime(departureUtc, originIata) : '--:--';
  const arrTime = arrivalUtc ? formatAirportTime(arrivalUtc, destinationIata) : '--:--';
  const boardTime = departureUtc
    ? formatAirportTime(new Date(new Date(departureUtc).getTime() - 45 * 60_000).toISOString(), originIata)
    : '--:--';
  const zone =
    cabinClass === 'BUSINESS'
      ? 'GROUP 1 · PRIORITY'
      : cabinClass === 'PREMIUM_ECONOMY'
        ? 'GROUP 2 · PREMIUM'
        : 'GROUP 3 · MAIN';
  const terminal = originIata === 'DEL' || originIata === 'BOM' ? 'T3' : originIata === 'LHR' ? 'T2' : 'T1';
  const cabinLabel = cabinClass.replace('_', ' ');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Digital boarding pass"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(10, 22, 20, 0.78)',
        backdropFilter: 'blur(8px)',
        zIndex: 130,
        display: 'grid',
        placeItems: 'center',
        padding: 16,
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 36, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 230, damping: 24 }}
        style={{ width: '100%', maxWidth: 700, display: 'grid', gap: 14 }}
      >
        {/* Top Confirmation Banner */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#FFFFFF' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <motion.span
              initial={{ scale: 0, rotate: -35 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', delay: 0.14 }}
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: 'rgba(200,169,106,0.2)',
                border: '1px solid #DFC285',
                display: 'grid',
                placeItems: 'center',
                color: '#F0D594',
              }}
            >
              <CheckCircle2 size={18} />
            </motion.span>
            <div>
              <strong style={{ fontSize: 16, display: 'block' }}>Digital Boarding Pass</strong>
              <span style={{ fontSize: 12, color: '#D4E4E0' }}>
                Ref {pnr} · Seat {seat} · Tap card to reveal barcode
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close boarding pass"
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.28)',
              background: 'rgba(255,255,255,0.1)',
              color: '#FFFFFF',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* 3D Flipping Perforated Boarding Pass (70% Crisp White / Ivory, Brand Green & Royal Gold accents) */}
        <div style={{ perspective: 1200 }}>
          <motion.div
            onClick={() => setFlipped((f) => !f)}
            animate={{ rotateY: flipped ? 180 : 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            style={{
              position: 'relative',
              width: '100%',
              minHeight: 372,
              transformStyle: 'preserve-3d',
              cursor: 'pointer',
            }}
          >
            {/* FRONT FACE — 70% White / Ivory */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backfaceVisibility: 'hidden',
                borderRadius: 20,
                overflow: 'hidden',
                background: 'linear-gradient(155deg, #FFFFFF 0%, #FCFBF7 68%, #F4EFE3 100%)',
                color: '#122422',
                border: '1.5px solid #D9C495',
                boxShadow: '0 28px 60px rgba(0,0,0,0.34)',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {/* Subtle metallic gold foil shimmer sweep */}
              <motion.div
                aria-hidden="true"
                initial={{ x: '-120%' }}
                animate={{ x: '220%' }}
                transition={{ duration: 1.4, delay: 0.3, ease: 'easeInOut' }}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '40%',
                  background: 'linear-gradient(105deg, transparent 0%, rgba(200,169,106,0.16) 50%, transparent 100%)',
                  pointerEvents: 'none',
                  zIndex: 2,
                }}
              />

              {/* Compact Brand Green Header Band */}
              <div
                style={{
                  padding: '14px 24px',
                  background: 'linear-gradient(90deg, #0A2E2A 0%, #11433D 100%)',
                  borderBottom: '2px solid #C8A96A',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span style={{ fontSize: 26, fontWeight: 700, color: '#E5C57F', fontFamily: "'Rozha One', 'Noto Serif Devanagari', serif" }}>
                    भारत
                  </span>
                  <span style={{ letterSpacing: '0.26em', fontSize: 10, fontWeight: 700, color: '#FFFFFF' }}>
                    AIRLINES
                  </span>
                </div>
                <span
                  style={{
                    padding: '4px 12px',
                    borderRadius: 999,
                    background: 'rgba(200,169,106,0.18)',
                    border: '1px solid rgba(229,197,127,0.65)',
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: '#F5DFAA',
                    letterSpacing: '0.08em',
                  }}
                >
                  <Sparkles size={10} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {cabinLabel}
                </span>
              </div>

              {/* Hero Route on Clean White Field */}
              <div style={{ padding: '22px 24px 12px', display: 'flex', alignItems: 'center', gap: 16 }}>
                <div>
                  <div style={{ fontSize: 'clamp(30px, 5vw, 44px)', fontWeight: 800, letterSpacing: '-0.025em', lineHeight: 1, color: '#0A2E2A' }}>
                    {originIata}
                  </div>
                  <div style={{ fontSize: 12, color: '#536462', marginTop: 5, fontWeight: 600 }}>
                    {depTime} · {depDate}
                  </div>
                </div>

                <div style={{ flex: 1, position: 'relative', height: 34, display: 'flex', alignItems: 'center' }}>
                  <div style={{ width: '100%', borderTop: '2px dashed #C8A96A' }} />
                  <span style={{ position: 'absolute', left: 0, width: 7, height: 7, borderRadius: '50%', background: '#0A2E2A' }} />
                  <span style={{ position: 'absolute', right: 0, width: 7, height: 7, borderRadius: '50%', background: '#C8A96A' }} />
                  <motion.div
                    initial={{ left: '4%' }}
                    animate={{ left: '84%' }}
                    transition={{ duration: 1.35, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    style={{ position: 'absolute', color: '#0A2E2A', transform: 'translateY(-1px)' }}
                  >
                    <Plane size={20} fill="#C8A96A" />
                  </motion.div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 'clamp(30px, 5vw, 44px)', fontWeight: 800, letterSpacing: '-0.025em', lineHeight: 1, color: '#0A2E2A' }}>
                    {destinationIata}
                  </div>
                  <div style={{ fontSize: 12, color: '#536462', marginTop: 5, fontWeight: 600 }}>
                    {arrTime} · {flightNumber}
                  </div>
                </div>
              </div>

              {/* Clean White Structured Info Grid (NO fixed gate!) */}
              <div
                style={{
                  padding: '12px 24px 14px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: 12,
                  borderTop: '1px solid #EAE3D3',
                  margin: '4px 0 0',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 9.5, color: '#7A8684', fontWeight: 700, letterSpacing: '0.1em' }}>PASSENGER</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 3, color: '#0A2E2A', overflowWrap: 'anywhere' }}>
                    {passengerName}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 9.5, color: '#7A8684', fontWeight: 700, letterSpacing: '0.1em' }}>BOARDING</div>
                  <div style={{ fontSize: 14, fontWeight: 700, marginTop: 3, color: '#0A2E2A' }}>{boardTime}</div>
                </div>
                <div>
                  <div style={{ fontSize: 9.5, color: '#7A8684', fontWeight: 700, letterSpacing: '0.1em' }}>TERMINAL</div>
                  <div style={{ fontSize: 14, fontWeight: 700, marginTop: 3, color: '#0A2E2A' }}>{terminal}</div>
                </div>
                <div
                  style={{
                    background: '#F8F2E4',
                    border: '1px solid #DCC28A',
                    borderRadius: 10,
                    padding: '6px 10px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 9, color: '#8A6B33', fontWeight: 700, letterSpacing: '0.12em' }}>SEAT</div>
                  <div style={{ fontSize: 21, fontWeight: 800, color: '#0A2E2A', lineHeight: 1.05 }}>{seat}</div>
                </div>
              </div>

              {/* Honest Gate Change Advisory */}
              <div
                style={{
                  margin: '0 24px 12px',
                  padding: '7px 12px',
                  borderRadius: 8,
                  background: '#F6F3EB',
                  border: '1px solid #E5DCC8',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 11,
                  color: '#52605E',
                }}
              >
                <Info size={13} color="#9A7638" />
                <span>Departure gate is assigned at the airport and may change — please check terminal displays before boarding.</span>
              </div>

              {/* Perforated Tear Line with Deep Semicircular Notches */}
              <div
                style={{
                  position: 'relative',
                  borderTop: '2px dashed #D3C39E',
                  marginTop: 'auto',
                  padding: '12px 24px',
                  background: '#FAF6EC',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ position: 'absolute', left: -11, top: -11, width: 22, height: 22, borderRadius: '50%', background: 'rgba(10,22,20,0.92)' }} />
                <span style={{ position: 'absolute', right: -11, top: -11, width: 22, height: 22, borderRadius: '50%', background: 'rgba(10,22,20,0.92)' }} />
                <div style={{ fontSize: 11.5, color: '#394846' }}>
                  <strong style={{ color: '#0A2E2A' }}>{zone}</strong> · {aircraftModel || 'Boeing 787-9'} · PNR{' '}
                  <strong style={{ color: '#8A6B33' }}>{pnr}</strong>
                </div>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#0A2E2A' }}>
                  Click card to flip for barcode →
                </span>
              </div>
            </div>

            {/* BACK FACE — Clean White Scannable Barcode Pass */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
                borderRadius: 20,
                padding: 28,
                background: '#FFFFFF',
                color: '#0A2E2A',
                border: '1.5px solid #C8A96A',
                boxShadow: '0 28px 60px rgba(0,0,0,0.34)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 14,
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.2em', color: '#8A6B33' }}>
                SCANNABLE BOARDING PASS · {flightNumber}
              </div>
              <svg width="300" height="76" viewBox="0 0 300 76" aria-label={`Boarding barcode for ${pnr}`}>
                {Array.from({ length: 50 }).map((_, i) => (
                  <rect
                    key={i}
                    x={i * 6 + 1}
                    y={4}
                    width={(i * 7 + pnr.charCodeAt(i % pnr.length) + seat.charCodeAt(0)) % 3 === 0 ? 4 : 2}
                    height={68}
                    fill="#0A2E2A"
                  />
                ))}
              </svg>
              <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: '0.18em', color: '#0A2E2A' }}>
                {pnr} · {seat} · {originIata} → {destinationIata}
              </div>
              <p style={{ margin: 0, fontSize: 12, color: '#536462', textAlign: 'center', maxWidth: 440, lineHeight: 1.55 }}>
                Present this pass with valid photo ID or passport at Terminal {terminal} security. Gate numbers are updated live on airport displays.
              </p>
            </div>
          </motion.div>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="btn-outline"
            style={{
              background: 'rgba(255,255,255,0.12)',
              color: '#FFFFFF',
              borderColor: 'rgba(229,197,127,0.65)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RotateCw size={14} /> {flipped ? 'Show Front' : 'Flip for Barcode'}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-primary"
              style={{ background: '#C8A96A', color: '#0A2E2A', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Printer size={14} /> Print / Save Pass
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-outline"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#FFFFFF', borderColor: 'rgba(255,255,255,0.32)' }}
            >
              Done
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
