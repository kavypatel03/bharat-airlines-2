import { useState } from 'react';
import { Ticket, CheckCircle2, Accessibility, XCircle } from 'lucide-react';
import { BoardingPassModal } from '../components/BoardingPassModal';
import { formatAirportDay, formatAirportTime } from '../data/catalog';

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
  }>;
  cabinClass: string;
  seatNumber?: string;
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
}

export function TripsAndCheckInPage({ trips, checkedInPnrs, busy, onPayTrip, onCancelTrip, onCheckIn }: Props) {
  const [lookupPnr, setLookupPnr] = useState('');
  const [activePass, setActivePass] = useState<{
    trip: SavedTrip;
    segment: NonNullable<SavedTrip['segments']>[number];
  } | null>(null);

  const visible = lookupPnr.trim()
    ? trips.filter((t) => t.pnr.toUpperCase().includes(lookupPnr.trim().toUpperCase()))
    : trips;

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
          onClose={() => setActivePass(null)}
        />
      )}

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
                    {segments.map((segment, index) => (
                      <p key={`${segment.flightNumber}-${index}`} style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)' }}>
                        Flight {index + 1}: <strong>{segment.flightNumber}</strong> · {segment.originIata}
                        {segment.departureUtc && ` ${formatAirportTime(segment.departureUtc, segment.originIata)} (${formatAirportDay(segment.departureUtc, segment.originIata)})`}
                        {' → '}{segment.destinationIata}
                        {segment.arrivalUtc && ` ${formatAirportTime(segment.arrivalUtc, segment.destinationIata)} (${formatAirportDay(segment.arrivalUtc, segment.destinationIata)})`}
                      </p>
                    ))}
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
                  {isCheckedIn && (
                    segments.map((segment, index) => (
                      <button
                        key={`${segment.flightNumber}-${index}`}
                        className="btn-primary"
                        onClick={() => setActivePass({ trip, segment })}
                      >
                        Boarding Pass · {segment.flightNumber}
                      </button>
                    ))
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
