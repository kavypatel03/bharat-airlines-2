import { useState } from 'react';
import { Ticket, CheckCircle2, Accessibility, XCircle, Armchair, X } from 'lucide-react';
import { BoardingPassModal } from '../components/BoardingPassModal';
import { SeatSelectionStep } from '../components/SeatSelectionStep';
import { formatAirportDay, formatAirportTime, type FareClass } from '../data/catalog';

export interface SavedTrip {
  pnr: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  segments?: Array<{
    flightNumber: string;
    originIata: string;
    destinationIata: string;
    departureUtc?: string;
    arrivalUtc?: string;
    aircraftModel?: string;
  }>;
  aircraftModel?: string;
  segmentModels?: Record<string, string>;
  cabinClass: string;
  seatNumber?: string;
  segmentSeats?: Record<string, string>;
  passengerName: string;
  baseFareINR: number;
  taxINR: number;
  extrasINR: number;
  totalINR: number;
  paymentStatus: string;
  ticketStatus: string;
  meal?: string;
  specialAssistance?: string[];
  transferLabel?: string;
  hotelName?: string;
}

interface Props {
  trips: SavedTrip[];
  checkedInPnrs: string[];
  busy: boolean;
  onPayTrip: (pnr: string) => Promise<void>;
  onCancelTrip: (pnr: string) => Promise<void>;
  onCheckIn: (pnr: string) => void;
  onUpdateTripSeats?: (pnr: string, primarySeat: string, segmentSeats: Record<string, string>) => void;
  onOpen3DCabin?: () => void;
}

export function TripsAndCheckInPage({
  trips,
  checkedInPnrs,
  busy,
  onPayTrip,
  onCancelTrip,
  onCheckIn,
  onUpdateTripSeats,
  onOpen3DCabin,
}: Props) {
  const [lookupPnr, setLookupPnr] = useState('');
  const [activePass, setActivePass] = useState<{
    trip: SavedTrip;
    segment: NonNullable<SavedTrip['segments']>[number];
  } | null>(null);
  const [seatEditTrip, setSeatEditTrip] = useState<SavedTrip | null>(null);
  const [draftPrimarySeat, setDraftPrimarySeat] = useState('');
  const [draftSegSeats, setDraftSegSeats] = useState<Record<string, string>>({});

  const visible = lookupPnr.trim()
    ? trips.filter((t) => t.pnr.toUpperCase().includes(lookupPnr.trim().toUpperCase()))
    : trips;

  const openSeatEditor = (trip: SavedTrip) => {
    setSeatEditTrip(trip);
    setDraftPrimarySeat(trip.seatNumber || '');
    setDraftSegSeats(trip.segmentSeats ? { ...trip.segmentSeats } : {});
  };

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {activePass && (
        <BoardingPassModal
          pnr={activePass.trip.pnr}
          passengerName={activePass.trip.passengerName}
          flightNumber={activePass.segment.flightNumber}
          originIata={activePass.segment.originIata}
          destinationIata={activePass.segment.destinationIata}
          cabinClass={activePass.trip.cabinClass}
          seatNumber={
            activePass.trip.segmentSeats?.[activePass.segment.flightNumber] ||
            activePass.trip.seatNumber
          }
          departureUtc={activePass.segment.departureUtc}
          arrivalUtc={activePass.segment.arrivalUtc}
          aircraftModel={
            activePass.segment.aircraftModel ||
            activePass.trip.segmentModels?.[activePass.segment.flightNumber] ||
            activePass.trip.aircraftModel
          }
          onClose={() => setActivePass(null)}
        />
      )}

      {seatEditTrip && (() => {
        const editSegments = (seatEditTrip.segments?.length
          ? seatEditTrip.segments
          : [{ flightNumber: seatEditTrip.flightNumber, originIata: seatEditTrip.originIata, destinationIata: seatEditTrip.destinationIata }]
        ).map((seg) => ({
          id: seg.flightNumber,
          flightNumber: seg.flightNumber,
          originIata: seg.originIata,
          destinationIata: seg.destinationIata,
          aircraftModel:
            seg.aircraftModel ||
            seatEditTrip.segmentModels?.[seg.flightNumber] ||
            seatEditTrip.aircraftModel ||
            'B787-9',
        }));

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Change seat for ${seatEditTrip.pnr}`}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(6, 18, 16, 0.78)',
              backdropFilter: 'blur(6px)',
              zIndex: 120,
              overflowY: 'auto',
              padding: 16,
            }}
          >
            <div className="surface-card" style={{ maxWidth: 1120, margin: '12px auto', padding: '18px 22px', display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--accent)', textTransform: 'uppercase' }}>
                  Manage Seat · Booking {seatEditTrip.pnr}
                </span>
                <button
                  type="button"
                  aria-label="Close seat selector"
                  onClick={() => setSeatEditTrip(null)}
                  style={{ width: 32, height: 32, borderRadius: 9, border: '1px solid var(--border)', background: 'var(--bg-subtle)', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
                >
                  <X size={15} />
                </button>
              </div>
              <SeatSelectionStep
                cabinClass={(seatEditTrip.cabinClass as FareClass) || 'ECONOMY'}
                flightNumber={editSegments[0].flightNumber}
                originIata={editSegments[0].originIata}
                destinationIata={editSegments[editSegments.length - 1].destinationIata}
                aircraftModel={editSegments[0].aircraftModel}
                segments={editSegments}
                segmentSeats={draftSegSeats}
                onSelectSegmentSeat={(segId, seat) =>
                  setDraftSegSeats((prev) => ({ ...prev, [segId]: seat }))
                }
                selectedSeat={draftPrimarySeat}
                onSelectSeat={setDraftPrimarySeat}
                onOpen3DCabin={() => onOpen3DCabin?.()}
                backLabel="Cancel"
                continueLabel="Save Seat Selection ✓"
                onBack={() => setSeatEditTrip(null)}
                onContinue={() => {
                  const firstId = editSegments[0].id;
                  const finalPrimary = draftSegSeats[firstId] || draftPrimarySeat || seatEditTrip.seatNumber || '21A';
                  onUpdateTripSeats?.(seatEditTrip.pnr, finalPrimary, {
                    ...draftSegSeats,
                    [firstId]: finalPrimary,
                  });
                  setSeatEditTrip(null);
                }}
              />
            </div>
          </div>
        );
      })()}

      <section className="surface-card">
        <div className="pill pill-accent" style={{ marginBottom: 10 }}>Manage Booking</div>
        <h1 style={{ fontSize: 34, marginBottom: 6 }}>My Trips &amp; Online Check-In</h1>
        <p style={{ fontSize: 14, color: 'var(--ink-secondary)', margin: '0 0 16px', maxWidth: 640 }}>
          View live ticket status, complete pending payments, check in online for your mobile boarding pass, or cancel with automatic seat restoration.
        </p>
        <input
          className="input"
          style={{ maxWidth: 340 }}
          placeholder="Search by booking reference (e.g. BH...)"
          value={lookupPnr}
          onChange={(e) => setLookupPnr(e.target.value)}
        />
      </section>

      {visible.length === 0 ? (
        <section className="surface-card" style={{ textAlign: 'center', padding: 48 }}>
          <Ticket size={32} color="var(--accent)" />
          <h2 style={{ fontSize: 24, marginTop: 12 }}>No reservations found</h2>
          <p style={{ fontSize: 14, color: 'var(--ink-secondary)', marginTop: 6 }}>
            Search available flights on the Flights page to create your first booking.
          </p>
        </section>
      ) : (
        visible.map((trip) => {
          const isCheckedIn = checkedInPnrs.includes(trip.pnr);
          const segments = trip.segments?.length
            ? trip.segments
            : [{ flightNumber: trip.flightNumber, originIata: trip.originIata, destinationIata: trip.destinationIata }];
          return (
            <article key={trip.pnr} className="surface-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16, alignItems: 'start' }}>
                <div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <span className="pill pill-accent">{trip.pnr}</span>
                    <span className={trip.ticketStatus === 'ISSUED' ? 'pill pill-success' : 'pill'}>{trip.ticketStatus}</span>
                    <span className="pill">{trip.paymentStatus}</span>
                  </div>
                  <h2 style={{ fontSize: 26 }}>{trip.originIata} → {trip.destinationIata}</h2>
                  <div style={{ display: 'grid', gap: 5, marginTop: 8 }}>
                    {segments.map((segment, index) => {
                      const legSeat = trip.segmentSeats?.[segment.flightNumber] || (index === 0 ? trip.seatNumber : undefined);
                      return (
                        <p key={`${segment.flightNumber}-${index}`} style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)' }}>
                          Flight {index + 1}: <strong>{segment.flightNumber}</strong> · {segment.originIata}
                          {segment.departureUtc && ` ${formatAirportTime(segment.departureUtc, segment.originIata)} (${formatAirportDay(segment.departureUtc, segment.originIata)})`}
                          {' → '}{segment.destinationIata}
                          {segment.arrivalUtc && ` ${formatAirportTime(segment.arrivalUtc, segment.destinationIata)} (${formatAirportDay(segment.arrivalUtc, segment.destinationIata)})`}
                          {legSeat && <> · Seat <strong>{legSeat}</strong></>}
                        </p>
                      );
                    })}
                  </div>
                  <p style={{ margin: '6px 0', fontSize: 14, color: 'var(--ink-secondary)' }}>
                    Passenger: <strong>{trip.passengerName}</strong> · Cabin: {trip.cabinClass.replace('_', ' ')}{trip.seatNumber ? <> · Seat: <strong>{trip.seatNumber}</strong></> : null}
                  </p>
                  <p style={{ margin: '4px 0', fontSize: 13, color: 'var(--ink-muted)' }}>
                    Base ₹{trip.baseFareINR.toLocaleString('en-IN')} + GST ₹{trip.taxINR.toLocaleString('en-IN')}
                    {trip.extrasINR > 0 ? ` + Add-ons ₹${trip.extrasINR.toLocaleString('en-IN')}` : ''} = <strong style={{ color: 'var(--ink-primary)' }}>₹{trip.totalINR.toLocaleString('en-IN')}</strong>
                  </p>
                  {(trip.meal || trip.transferLabel || trip.hotelName) && (
                    <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {trip.meal && `Meal: ${trip.meal}`}
                      {trip.transferLabel && ` · Transfer: ${trip.transferLabel}`}
                      {trip.hotelName && ` · Hotel: ${trip.hotelName}`}
                    </p>
                  )}
                  {trip.specialAssistance && trip.specialAssistance.length > 0 && (
                    <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Accessibility size={14} /> Assistance: {trip.specialAssistance.join(', ')}
                    </p>
                  )}
                  {isCheckedIn && (
                    <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--success)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <CheckCircle2 size={14} /> Checked in online · Boarding pass ready
                    </p>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {trip.paymentStatus === 'PENDING' && trip.ticketStatus !== 'CANCELLED' && (
                    <button className="btn-primary" disabled={busy} onClick={() => void onPayTrip(trip.pnr)}>
                      Complete Payment
                    </button>
                  )}
                  {trip.ticketStatus === 'ISSUED' && !isCheckedIn && (
                    <button
                      className="btn-primary"
                      onClick={() => {
                        onCheckIn(trip.pnr);
                        setActivePass({ trip, segment: segments[0] });
                      }}
                    >
                      Online Check-In
                    </button>
                  )}
                  {trip.ticketStatus === 'ISSUED' && (
                    segments.map((segment, index) => (
                      <button
                        key={`${segment.flightNumber}-${index}`}
                        className={isCheckedIn ? 'btn-primary' : 'btn-outline'}
                        onClick={() => setActivePass({ trip, segment })}
                      >
                        Boarding Pass · {segment.flightNumber}
                      </button>
                    ))
                  )}
                  {trip.ticketStatus !== 'CANCELLED' && trip.ticketStatus !== 'FLOWN' && onUpdateTripSeats && (
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => openSeatEditor(trip)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    >
                      <Armchair size={14} /> Change Seat
                    </button>
                  )}
                  {trip.ticketStatus !== 'CANCELLED' && trip.ticketStatus !== 'FLOWN' && (
                    <button className="btn-outline" disabled={busy} onClick={() => void onCancelTrip(trip.pnr)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <XCircle size={14} /> Cancel
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })
      )}
    </div>
  );
}
