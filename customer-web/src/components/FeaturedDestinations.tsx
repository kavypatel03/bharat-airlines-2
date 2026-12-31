import { motion } from 'framer-motion';
import { ArrowRight, CalendarDays, Clock, Plane } from 'lucide-react';
import { AIRPORTS, formatAirportDay, formatDuration } from '../data/catalog';

interface OperatingFlight {
  _id: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  departureUtc: string;
  arrivalUtc: string;
  aircraftModel: string;
  seatsAvailable: number;
  totalPriceWithTaxesINR: number;
  status?: string;
}

const CITY_META: Record<string, { city: string; country: string; image: string; gradient: string }> = {
  DEL: {
    city: 'New Delhi',
    country: 'India',
    image: 'https://images.unsplash.com/photo-1587474260584-136574528ed5?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #1E1328 0%, #8A5A2B 100%)',
  },
  BOM: {
    city: 'Mumbai',
    country: 'India',
    image: 'https://images.unsplash.com/photo-1570168007204-dfb528c6958f?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #1A2433 0%, #7C5230 100%)',
  },
  SIN: {
    city: 'Singapore',
    country: 'Singapore',
    image: 'https://images.unsplash.com/photo-1525625293386-3f8f99389edd?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #142B3B 0%, #2C1233 100%)',
  },
  LHR: {
    city: 'London',
    country: 'United Kingdom',
    image: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #1D2433 0%, #4E2A4F 100%)',
  },
  DXB: {
    city: 'Dubai',
    country: 'United Arab Emirates',
    image: 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #2C1233 0%, #6B4423 100%)',
  },
  CDG: {
    city: 'Paris',
    country: 'France',
    image: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #1F2536 0%, #6E4A42 100%)',
  },
  FRA: {
    city: 'Frankfurt',
    country: 'Germany',
    image: 'https://images.unsplash.com/photo-1467269204594-9661b134dd2b?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #252031 0%, #5B4333 100%)',
  },
  SYD: {
    city: 'Sydney',
    country: 'Australia',
    image: 'https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #0E2A3A 0%, #2A435C 100%)',
  },
};

export function FeaturedDestinations({
  operatingFlights,
  reduceMotion,
  onBookRoute,
}: {
  operatingFlights: OperatingFlight[];
  reduceMotion: boolean;
  onBookRoute: (origin: string, destination: string) => void;
}) {
  // Build cards 100% dynamically from real, bookable Command Center routes (zero hardcoded fake routes)
  const routeMap = new Map<
    string,
    {
      flight: OperatingFlight;
      count: number;
      minFareINR: number;
      totalSeats: number;
    }
  >();

  for (const f of operatingFlights) {
    if (f.status && f.status !== 'SCHEDULED' && f.status !== 'DELAYED') continue;
    if (f.seatsAvailable <= 0) continue;
    if (new Date(f.departureUtc).getTime() <= Date.now()) continue;
    const key = `${f.originIata}-${f.destinationIata}`;
    const existing = routeMap.get(key);
    if (!existing) {
      routeMap.set(key, { flight: f, count: 1, minFareINR: f.totalPriceWithTaxesINR, totalSeats: f.seatsAvailable });
    } else {
      existing.count += 1;
      existing.totalSeats += f.seatsAvailable;
      if (f.departureUtc < existing.flight.departureUtc) existing.flight = f;
      if (f.totalPriceWithTaxesINR < existing.minFareINR) existing.minFareINR = f.totalPriceWithTaxesINR;
    }
  }

  const liveCards = [...routeMap.values()].sort((a, b) =>
    a.flight.departureUtc.localeCompare(b.flight.departureUtc)
  );

  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', flexWrap: 'wrap', gap: 12, marginBottom: 22 }}>
        <div>
          <div className="pill pill-accent" style={{ marginBottom: 8 }}>Live Network</div>
          <h2 style={{ fontSize: 38 }}>Active Routes &amp; Bookable Fares</h2>
          <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--ink-secondary)' }}>
            {liveCards.length > 0
              ? `Showing all ${liveCards.length} active routes synced live from the Bharat Airlines Command Center.`
              : 'No active routes are currently published in the Command Center.'}
          </p>
        </div>
      </div>

      {liveCards.length === 0 ? (
        <div
          style={{
            padding: 28,
            borderRadius: 16,
            border: '1px dashed var(--border)',
            background: 'var(--bg-surface)',
            textAlign: 'center',
            color: 'var(--ink-secondary)',
            fontSize: 14,
          }}
        >
          No bookable flights are scheduled yet. Publish a route in the Command Center and it will appear here immediately.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 20 }}>
          {liveCards.map(({ flight, count, minFareINR, totalSeats }, idx) => {
            const originInfo = AIRPORTS.find((a) => a.iata === flight.originIata);
            const destInfo = AIRPORTS.find((a) => a.iata === flight.destinationIata);
            const meta = CITY_META[flight.destinationIata] ?? {
              city: destInfo?.city || flight.destinationIata,
              country: 'Live Route',
              image: '',
              gradient: 'linear-gradient(135deg, #162B30 0%, #3A4B5C 100%)',
            };
            const durationMin = Math.max(
              30,
              Math.round((new Date(flight.arrivalUtc).getTime() - new Date(flight.departureUtc).getTime()) / 60_000)
            );
            const firstDay = formatAirportDay(flight.departureUtc, flight.originIata);

            return (
              <motion.article
                key={`${flight.originIata}-${flight.destinationIata}`}
                className="cabin-card"
                initial={reduceMotion ? false : { opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.35, delay: reduceMotion ? 0 : Math.min(idx, 5) * 0.04 }}
                style={{ display: 'flex', flexDirection: 'column' }}
              >
                <div style={{ position: 'relative', height: 185, background: meta.gradient, overflow: 'hidden' }}>
                  {meta.image && (
                    <img
                      src={meta.image}
                      alt={`${meta.city}, ${meta.country}`}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  )}
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'linear-gradient(to top, rgba(16,18,28,0.78) 0%, rgba(16,18,28,0.08) 60%)',
                    }}
                  />
                  <div style={{ position: 'absolute', top: 12, left: 12, right: 12, display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <span className="pill pill-success" style={{ background: 'rgba(236,246,241,0.95)' }}>
                      <Plane size={11} /> {flight.flightNumber} · Live
                    </span>
                    <span className="pill" style={{ background: 'rgba(255,255,255,0.92)' }}>
                      {flight.aircraftModel}
                    </span>
                  </div>
                  <div style={{ position: 'absolute', bottom: 12, left: 14, right: 14, color: '#FFFFFF' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', opacity: 0.88 }}>
                      {originInfo?.city || flight.originIata} → {meta.country}
                    </div>
                    <h3 style={{ fontSize: 26, color: '#FFFFFF', lineHeight: 1.1 }}>{meta.city}</h3>
                  </div>
                </div>

                <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600 }}>
                    <span>{flight.originIata} → {flight.destinationIata}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={12} /> {formatDuration(durationMin)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-secondary)' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <CalendarDays size={12} /> Next: {firstDay}
                    </span>
                    <span>{count} flight(s) · {totalSeats.toLocaleString('en-IN')} seats</span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', borderTop: '1px solid var(--border)', paddingTop: 12, marginTop: 'auto' }}>
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)' }}>
                        Economy from (incl. GST)
                      </div>
                      <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--brand)' }}>
                        ₹{minFareINR.toLocaleString('en-IN')}
                      </div>
                      <div style={{ fontSize: 10.5, color: 'var(--ink-secondary)' }}>
                        Prem Eco &amp; Business available
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: '8px 14px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                      onClick={() => onBookRoute(flight.originIata, flight.destinationIata)}
                    >
                      Book Now <ArrowRight size={13} />
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </section>
  );
}
