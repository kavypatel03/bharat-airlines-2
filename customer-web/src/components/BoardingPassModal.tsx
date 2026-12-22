import { useState } from 'react';
import { X, Printer, RotateCw } from 'lucide-react';

interface Props {
  pnr: string;
  passengerName: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  cabinClass: string;
  onClose: () => void;
}

const SEATS = [
  '12A', '12B', '12C', '12D', '12E', '12F',
  '14A', '14B', '14C', '14D', '14E', '14F',
  '16A', '16B', '16C', '16D', '16E', '16F',
];

export function BoardingPassModal({
  pnr,
  passengerName,
  flightNumber,
  originIata,
  destinationIata,
  cabinClass,
  onClose,
}: Props) {
  const [selectedSeat, setSelectedSeat] = useState('12A');
  const [flipped, setFlipped] = useState(false);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Seat selection and mobile boarding pass"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(20,4,17,0.8)',
        zIndex: 110,
        display: 'grid',
        placeItems: 'center',
        padding: 16,
      }}
    >
      <div className="card" style={{ width: '100%', maxWidth: 640, maxHeight: '92vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ fontSize: 26 }}>Seat &amp; Mobile Boarding Pass</h2>
          <button onClick={onClose} className="btn-outline" aria-label="Close boarding pass">
            <X size={16} />
          </button>
        </div>

        <p style={{ fontSize: 12, color: '#5C2F53', margin: '0 0 10px' }}>Choose your preferred seat:</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6, marginBottom: 18 }}>
          {SEATS.map((seat) => (
            <button
              key={seat}
              type="button"
              onClick={() => setSelectedSeat(seat)}
              style={{
                padding: '7px 0',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                border: '1px solid #C9A24B',
                background: selectedSeat === seat ? '#47143D' : '#FFFDF8',
                color: selectedSeat === seat ? '#E6CE8D' : '#2B0B24',
              }}
            >
              {seat}
            </button>
          ))}
        </div>

        {/* 3D Flipping Boarding Pass */}
        <div style={{ perspective: 1000, marginBottom: 14 }}>
          <div
            onClick={() => setFlipped((f) => !f)}
            style={{
              position: 'relative',
              width: '100%',
              minHeight: 210,
              transformStyle: 'preserve-3d',
              transition: 'transform 0.6s ease',
              transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
              cursor: 'pointer',
            }}
          >
            {/* Front Face */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backfaceVisibility: 'hidden',
                borderRadius: 16,
                padding: 20,
                background: 'linear-gradient(135deg, #47143D 0%, #280B22 100%)',
                color: '#F8F3E8',
                border: '1px solid #C9A24B',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <span className="brand-hindi" style={{ fontSize: 24, color: '#C9A24B', marginRight: 6 }}>भारत</span>
                  <span style={{ letterSpacing: '0.24em', fontSize: 10, fontWeight: 700 }}>AIRLINES</span>
                </div>
                <span style={{ fontSize: 11, color: '#E6CE8D', fontWeight: 700 }}>{cabinClass.replace('_', ' ')}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 32, fontWeight: 700 }}>{originIata}</div>
                  <div style={{ fontSize: 11, opacity: 0.75 }}>Flight {flightNumber}</div>
                </div>
                <div style={{ flex: 1, height: 1, background: 'rgba(201,162,75,0.5)', margin: '0 16px' }} />
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 32, fontWeight: 700 }}>{destinationIata}</div>
                  <div style={{ fontSize: 11, opacity: 0.75 }}>Seat {selectedSeat}</div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                <span><strong>{passengerName}</strong></span>
                <span>PNR: <strong>{pnr}</strong></span>
              </div>
            </div>

            {/* Back Face */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
                borderRadius: 16,
                padding: 20,
                background: '#FFFDF8',
                color: '#2B0B24',
                border: '2px solid #C9A24B',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <svg width="260" height="58" viewBox="0 0 260 58" aria-label={`Boarding barcode for ${pnr}`}>
                {Array.from({ length: 42 }).map((_, i) => (
                  <rect
                    key={i}
                    x={i * 6 + 4}
                    y={4}
                    width={(i * 7 + pnr.charCodeAt(i % pnr.length)) % 3 === 0 ? 4 : 2}
                    height={50}
                    fill="#2B0B24"
                  />
                ))}
              </svg>
              <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.2em' }}>{pnr}-{selectedSeat}</div>
              <div style={{ fontSize: 11, color: '#5C2F53', textAlign: 'center' }}>
                Arrive at the airport early with valid passport and travel documents.
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={() => setFlipped((f) => !f)} className="btn-outline" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <RotateCw size={14} /> {flipped ? 'Show Front' : 'Flip for Barcode'}
          </button>
          <button onClick={() => window.print()} className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Printer size={14} /> Print Boarding Pass
          </button>
        </div>
      </div>
    </div>
  );
}
