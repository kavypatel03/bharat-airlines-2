import { motion } from 'framer-motion';
import { ArrowRight, Clock, Plane } from 'lucide-react';

interface OperatingFlight {
  _id: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  aircraftModel: string;
  seatsAvailable: number;
  totalPriceWithTaxesINR: number;
}

interface DestinationCard {
  id: string;
  city: string;
  country: string;
  origin: string;
  destination: string;
  duration: string;
  tagline: string;
  image: string;
  gradient: string;
}

const DESTINATIONS: DestinationCard[] = [
  {
    id: 'dxb',
    city: 'Dubai',
    country: 'United Arab Emirates',
    origin: 'DEL',
    destination: 'DXB',
    duration: '3h 55m',
    tagline: 'Skyline luxury, desert dunes & seamless Gulf connections',
    image: 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #2C1233 0%, #6B4423 100%)',
  },
  {
    id: 'del-ret',
    city: 'New Delhi',
    country: 'India',
    origin: 'DXB',
    destination: 'DEL',
    duration: '3h 40m',
    tagline: 'Direct return to India’s vibrant heritage & hub capital',
    image: 'https://images.unsplash.com/photo-1587474260584-136574528ed5?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #1E1328 0%, #8A5A2B 100%)',
  },
  {
    id: 'sin',
    city: 'Singapore',
    country: 'Singapore',
    origin: 'BOM',
    destination: 'SIN',
    duration: '5h 30m',
    tagline: 'Garden city skyline, culinary gems & Asia-Pacific gateway',
    image: 'https://images.unsplash.com/photo-1525625293386-3f8f99389edd?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #142B3B 0%, #2C1233 100%)',
  },
  {
    id: 'lhr',
    city: 'London',
    country: 'United Kingdom',
    origin: 'DEL',
    destination: 'LHR',
    duration: '9h 25m',
    tagline: 'West End culture, timeless architecture & global business hub',
    image: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #1D2433 0%, #4E2A4F 100%)',
  },
  {
    id: 'fra',
    city: 'Frankfurt',
    country: 'Germany',
    origin: 'DEL',
    destination: 'FRA',
    duration: '8h 40m',
    tagline: 'Heart of European trade, rail links & scenic riverfronts',
    image: 'https://images.unsplash.com/photo-1467269204594-9661b134dd2b?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #252031 0%, #5B4333 100%)',
  },
  {
    id: 'syd',
    city: 'Sydney',
    country: 'Australia',
    origin: 'SIN',
    destination: 'SYD',
    duration: '7h 50m',
    tagline: 'Harbour sails, coastal escapes & long-haul comfort',
    image: 'https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?auto=format&fit=crop&w=900&q=80',
    gradient: 'linear-gradient(135deg, #0E2A3A 0%, #2A435C 100%)',
  },
];

export function FeaturedDestinations({
  operatingFlights,
  reduceMotion,
  onBookRoute,
}: {
  operatingFlights: OperatingFlight[];
  reduceMotion: boolean;
  onBookRoute: (origin: string, destination: string) => void;
}) {
  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', flexWrap: 'wrap', gap: 12, marginBottom: 22 }}>
        <div>
          <div className="pill pill-accent" style={{ marginBottom: 8 }}>Explore Destinations</div>
          <h2 style={{ fontSize: 38 }}>Signature Routes &amp; Live Fares</h2>
          <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--ink-secondary)' }}>
            Live fares reflect active schedules synced from the Command Center. Planned routes unlock once approved and assigned.
          </p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 20 }}>
        {DESTINATIONS.map((dest, idx) => {
          const liveFlight = operatingFlights.find(
            (f) => f.originIata === dest.origin && f.destinationIata === dest.destination
          );
          return (
            <motion.article
              key={dest.id}
              className="cabin-card"
              initial={reduceMotion ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.4, delay: reduceMotion ? 0 : idx * 0.05 }}
              style={{ display: 'flex', flexDirection: 'column' }}
            >
              <div style={{ position: 'relative', height: 205, background: dest.gradient, overflow: 'hidden' }}>
                <img
                  src={dest.image}
                  alt={`${dest.city}, ${dest.country}`}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(to top, rgba(22,10,27,0.72) 0%, rgba(22,10,27,0.08) 60%)',
                  }}
                />
                <div style={{ position: 'absolute', top: 12, left: 12 }}>
                  <span
                    className={liveFlight ? 'pill pill-success' : 'pill'}
                    style={{ background: liveFlight ? 'rgba(236,246,241,0.95)' : 'rgba(255,255,255,0.9)' }}
                  >
                    <Plane size={11} /> {liveFlight ? 'Live · Available' : 'Planned Route'}
                  </span>
                </div>
                <div style={{ position: 'absolute', bottom: 12, left: 14, right: 14, color: '#FFFFFF' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', opacity: 0.85 }}>
                    {dest.country}
                  </div>
                  <h3 style={{ fontSize: 28, color: '#FFFFFF', lineHeight: 1.08 }}>{dest.city}</h3>
                </div>
              </div>

              <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600 }}>
                  <span>{dest.origin} → {dest.destination}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Clock size={12} /> {dest.duration}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5, flex: 1 }}>
                  {dest.tagline}
                </p>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', borderTop: '1px solid var(--border)', paddingTop: 12, marginTop: 4 }}>
                  {liveFlight ? (
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)' }}>
                        From (incl. taxes) · {liveFlight.seatsAvailable} left
                      </div>
                      <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--brand)' }}>
                        ₹{liveFlight.totalPriceWithTaxesINR.toLocaleString('en-IN')}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)' }}>
                        Schedule status
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                        Awaiting route approval
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    className={liveFlight ? 'btn-primary' : 'btn-outline'}
                    style={{ padding: '8px 14px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    onClick={() => onBookRoute(dest.origin, dest.destination)}
                  >
                    {liveFlight ? 'Book Now' : 'Check Status'} <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            </motion.article>
          );
        })}
      </div>
    </section>
  );
}
