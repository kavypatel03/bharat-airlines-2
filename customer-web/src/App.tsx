import { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { AnimatePresence, motion, useScroll, useSpring, useTransform } from 'framer-motion';
import {
  Plane,
  Search,
  CheckCircle2,
  Accessibility,
  User,
  Luggage,
  Armchair,
  Car,
  ArrowRight,
  ArrowLeftRight,
  Gift,
  Sparkles,
  CalendarDays,
} from 'lucide-react';
import { CabinTourModal } from './components/CabinTourModal';
import { FareCalendarPicker } from './components/FareCalendarPicker';
import { CustomerToolsSection } from './components/CustomerTools';
import { FeaturedDestinations } from './components/FeaturedDestinations';
import { AviationCompassHUD } from './components/AviationCompassHUD';
import { BrandSplashLoader } from './components/BrandSplashLoader';
import { SeatSelectionStep } from './components/SeatSelectionStep';
import { BoardingPassModal } from './components/BoardingPassModal';

const FlightExperienceModal = lazy(() =>
  import('./components/FlightExperienceModal').then((m) => ({ default: m.FlightExperienceModal }))
);
import {
  AIRPORTS,
  ASSISTANCE_OPTIONS,
  COPY,
  FARE_FAMILIES,
  HOTEL_OPTIONS,
  MEAL_OPTIONS,
  TRANSFER_OPTIONS,
  formatAirportDay,
  formatAirportIsoDate,
  formatAirportTime,
  formatDuration,
  type FareClass,
  type Lang,
  type PageKey,
} from './data/catalog';
import { apiUrl } from './data/api';
import {
  buildAvailableDatesMap,
  buildConnectingRouteSummaries,
  buildInstantOffers,
  findNearestAvailableDates,
  resolveLegCabinFares,
  sumCabinFares,
  type CabinFaresMap,
  type ConnectingRouteSummary,
} from './data/instantSearch';
import { TripsAndCheckInPage, type SavedTrip } from './pages/TripsAndCheckInPage';
import { CorporatePage, HelpAndLegalPage, LoyaltyPage, OffersAndLayoverPage } from './pages/InfoAndPortalsPages';
import { ProfilePage } from './pages/ProfilePage';

interface FlightResult {
  _id: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  departureUtc: string;
  arrivalUtc: string;
  aircraftModel: string;
  seatsAvailable: number;
  baseFareINR: number;
  gstRatePct?: number;
  taxINR: number;
  totalPriceWithTaxesINR: number;
  fareBuckets?: Array<{ code?: string; cabin: FareClass; fareINR: number; seatsAllocated: number }>;
  cabinFares?: CabinFaresMap;
  status?: string;
}

interface FlightOffer {
  offerId: string;
  kind: 'NONSTOP' | 'CONNECTING';
  stops: number;
  viaHub: string | null;
  layoverMinutes: number;
  elapsedMinutes: number;
  seatsAvailable: number;
  baseFareINR: number;
  taxINR: number;
  totalPriceWithTaxesINR: number;
  cabinFares?: CabinFaresMap;
  legs: FlightResult[];
}

function getOfferCabinFares(offer: FlightOffer): CabinFaresMap {
  if (offer.cabinFares?.ECONOMY && offer.cabinFares?.PREMIUM_ECONOMY && offer.cabinFares?.BUSINESS) {
    return offer.cabinFares;
  }
  const legs = offer.legs.map((l) => resolveLegCabinFares(l));
  return legs.length >= 2 ? sumCabinFares(legs[0], legs[1]) : legs[0];
}

const JOURNEY_STEPS = [
  'Booking confirmed',
  'Documents checked',
  'Check-in open',
  'Airport journey',
  'Bag accepted',
  'Security & boarding',
  'Departed',
  'Bag arrived',
  'Trip completed',
];

const CABIN_SHOWCASE = [
  {
    key: 'ECONOMY' as FareClass,
    title: 'Economy Classic',
    subtitle: '31–32" legroom · Regional warm dining · 25 kg baggage',
    image: '/cabins/a350_cabin.jpg',
  },
  {
    key: 'PREMIUM_ECONOMY' as FareClass,
    title: 'Premium Economy',
    subtitle: '38" pitch with leg rest · Priority boarding · Three-course dining',
    image: '/cabins/a321_cabin.jpg',
  },
  {
    key: 'BUSINESS' as FareClass,
    title: 'Business Suite',
    subtitle: '1-2-1 lie-flat suite · Hub lounge access · Dine-on-demand',
    image: '/cabins/a350_business.jpg',
  },
];

function makeIdempotencyKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function dateOffsetFromToday(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function LiveRouteShortcuts({
  routes,
  connections,
  online,
  onSelect,
}: {
  routes: FlightResult[];
  connections: ConnectingRouteSummary[];
  online: boolean;
  onSelect: (origin: string, destination: string, dateHint?: string) => void;
}) {
  return (
    <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <span
          className={online ? 'pill pill-success' : 'pill'}
          style={{ fontSize: 11, whiteSpace: 'nowrap' }}
        >
          {online ? `${routes.length} nonstop pairs` : 'Schedule service offline'}
        </span>
        {online &&
          routes.map((flight) => (
            <button
              key={`${flight.originIata}-${flight.destinationIata}`}
              type="button"
              className="pill pill-accent"
              style={{ cursor: 'pointer' }}
              onClick={() => onSelect(flight.originIata, flight.destinationIata)}
            >
              {flight.originIata} → {flight.destinationIata}
            </button>
          ))}
      </div>
      {online && connections.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <span className="pill" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>
            {connections.length} third-country connections via India
          </span>
          {connections.map((c) => (
            <button
              key={`${c.originIata}-${c.destinationIata}-${c.viaHub}`}
              type="button"
              className="pill"
              style={{ cursor: 'pointer', borderColor: 'rgba(200,169,106,0.55)', background: 'rgba(200,169,106,0.12)' }}
              onClick={() => onSelect(c.originIata, c.destinationIata, c.firstDate)}
            >
              {c.originIata} → {c.destinationIata} · via {c.viaHub} ({formatDuration(c.layoverMinutes)})
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FlightOfferCard({
  offer,
  selected,
  activeCabin,
  onSelectCabin,
  actionLabel,
  onSelect,
}: {
  offer: FlightOffer;
  selected: boolean;
  activeCabin: FareClass;
  onSelectCabin: (cabin: FareClass) => void;
  actionLabel: string;
  onSelect: () => void;
}) {
  const firstLeg = offer.legs[0];
  const lastLeg = offer.legs[offer.legs.length - 1];
  if (!firstLeg || !lastLeg) return null;
  const fares = getOfferCabinFares(offer);
  const activeQuote = fares[activeCabin];
  const stopAirport = offer.viaHub ? AIRPORTS.find((airport) => airport.iata === offer.viaHub) : undefined;
  const stopLabel = stopAirport
    ? `${stopAirport.city} · ${stopAirport.name} (${stopAirport.iata})`
    : offer.viaHub;

  return (
    <article
      className="surface-card"
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 18,
        alignItems: 'center',
        borderColor: selected ? 'var(--accent)' : 'var(--border)',
      }}
    >
      <div style={{ flex: '1 1 540px', minWidth: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          <span className="pill pill-accent">{offer.stops === 0 ? 'NONSTOP' : `${offer.stops} STOP`}</span>
          {stopAirport && (
            <span className="pill pill-accent" title={stopAirport.name}>
              Via {stopAirport.city} · {stopAirport.iata}
            </span>
          )}
          <span className="pill">{formatDuration(offer.elapsedMinutes)} total journey</span>
          <span className="pill pill-success">{offer.seatsAvailable} seats left</span>
          {offer.stops > 0 && <span className="pill">One booking · {offer.legs.length} flights</span>}
        </div>
        <h2 style={{ fontSize: 24, margin: '0 0 12px' }}>{firstLeg.originIata} → {lastLeg.destinationIata}</h2>
        <div style={{ display: 'grid', gap: 10 }}>
          {offer.legs.map((leg, index) => (
            <div key={leg._id} style={{ display: 'grid', gap: 8 }}>
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--bg-page)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
                  <span className="pill pill-accent">{leg.flightNumber}</span>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{leg.aircraftModel}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 26px minmax(0, 1fr)', alignItems: 'center', gap: 8 }}>
                  <div>
                    <strong style={{ display: 'block', fontSize: 21 }}>{formatAirportTime(leg.departureUtc, leg.originIata)}</strong>
                    <span style={{ display: 'block', fontSize: 11, color: 'var(--ink-muted)' }}>
                      {formatAirportDay(leg.departureUtc, leg.originIata)} · {leg.originIata}
                    </span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {AIRPORTS.find((airport) => airport.iata === leg.originIata)?.city}
                    </span>
                  </div>
                  <ArrowRight size={17} color="var(--accent)" aria-hidden="true" />
                  <div style={{ textAlign: 'right' }}>
                    <strong style={{ display: 'block', fontSize: 21 }}>{formatAirportTime(leg.arrivalUtc, leg.destinationIata)}</strong>
                    <span style={{ display: 'block', fontSize: 11, color: 'var(--ink-muted)' }}>
                      {formatAirportDay(leg.arrivalUtc, leg.destinationIata)} · {leg.destinationIata}
                    </span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {AIRPORTS.find((airport) => airport.iata === leg.destinationIata)?.city}
                    </span>
                  </div>
                </div>
              </div>
              {index < offer.legs.length - 1 && (
                <div
                  style={{
                    marginLeft: 18,
                    padding: '10px 14px',
                    borderLeft: '3px solid var(--accent)',
                    borderRadius: '0 10px 10px 0',
                    background: 'var(--accent-soft)',
                  }}
                >
                  <strong style={{ display: 'block', fontSize: 13 }}>
                    Change planes · {stopLabel}
                  </strong>
                  <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                    {formatDuration(offer.layoverMinutes)} layover · next flight departs {formatAirportTime(offer.legs[index + 1].departureUtc, offer.legs[index + 1].originIata)}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div style={{ flex: '1 1 320px', display: 'grid', gap: 10 }}>
        {/* Live 3-cabin fare strip (Economy / Premium Economy / Business Suite) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
          {(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS'] as FareClass[]).map((cKey) => {
            const q = fares[cKey];
            const isActive = cKey === activeCabin;
            const shortLabel = cKey === 'ECONOMY' ? 'Economy' : cKey === 'PREMIUM_ECONOMY' ? 'Prem Eco' : 'Business';
            return (
              <button
                key={cKey}
                type="button"
                onClick={() => onSelectCabin(cKey)}
                aria-pressed={isActive}
                style={{
                  padding: '8px 6px',
                  borderRadius: 10,
                  border: isActive ? '1.5px solid var(--brand)' : '1px solid var(--border)',
                  background: isActive ? 'var(--brand)' : 'var(--bg-subtle)',
                  color: isActive ? '#FFFFFF' : 'var(--ink-primary)',
                  cursor: 'pointer',
                  textAlign: 'center',
                  display: 'grid',
                  gap: 2,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', opacity: isActive ? 0.85 : 0.72 }}>
                  {shortLabel}
                </span>
                <strong style={{ fontSize: 13 }}>
                  ₹{q.totalPriceWithTaxesINR.toLocaleString('en-IN')}
                </strong>
                <span style={{ fontSize: 9.5, opacity: isActive ? 0.78 : 0.65 }}>
                  incl. {q.gstRatePct}% GST
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--brand)', lineHeight: 1.1 }}>
              ₹{activeQuote.totalPriceWithTaxesINR.toLocaleString('en-IN')}
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
              {activeCabin.replace('_', ' ')} · base ₹{activeQuote.baseFareINR.toLocaleString('en-IN')} + {activeQuote.gstRatePct}% GST
            </div>
          </div>
          <button
            type="button"
            className={selected ? 'btn-outline' : 'btn-primary'}
            aria-pressed={selected}
            onClick={onSelect}
          >
            {selected ? 'Selected' : actionLabel} <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </article>
  );
}

export default function App() {
  const [page, setPage] = useState<PageKey>('home');
  const [lang, setLang] = useState<Lang>('en');
  const [reduceMotion, setReduceMotion] = useState(false);
  const [showCabinTour, setShowCabinTour] = useState(false);
  const [showExperience, setShowExperience] = useState(false);

  // Live routes loaded directly from Command Center backend
  const [operatingFlights, setOperatingFlights] = useState<FlightResult[]>([]);
  const [backendOnline, setBackendOnline] = useState(true);
  const autoSelectedRouteRef = useRef(false);

  // Search
  const [origin, setOrigin] = useState('DEL');
  const [destination, setDestination] = useState('DXB');
  const [travelDate, setTravelDate] = useState(() => dateOffsetFromToday(7));
  const [returnDate, setReturnDate] = useState(() => dateOffsetFromToday(14));
  const [tripType, setTripType] = useState<'ONE_WAY' | 'ROUND_TRIP'>('ONE_WAY');
  const [cabinClass, setCabinClass] = useState<FareClass>('ECONOMY');
  const [flights, setFlights] = useState<FlightOffer[]>([]);
  const [returnFlights, setReturnFlights] = useState<FlightOffer[]>([]);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncingSearch, setSyncingSearch] = useState(false);
  const searchReqIdRef = useRef(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  // Selected flight checkout builder (guided 4-step wizard!)
  const [selectedFlight, setSelectedFlight] = useState<FlightOffer | null>(null);
  const [selectedReturnFlight, setSelectedReturnFlight] = useState<FlightOffer | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<'PASSENGER' | 'SEAT' | 'REVIEW'>('PASSENGER');
  const [selectedSeat, setSelectedSeat] = useState('');
  const [segmentSeats, setSegmentSeats] = useState<Record<string, string>>({});
  const [issuedBoardingPass, setIssuedBoardingPass] = useState<{
    trip: SavedTrip;
    segment: NonNullable<SavedTrip['segments']>[number];
  } | null>(null);
  const [checkoutError, setCheckoutError] = useState('');
  const pendingReserveRef = useRef(false);
  const pendingSelectRef = useRef<{ kind: 'OUTBOUND' | 'RETURN'; offer: FlightOffer } | null>(null);
  const [passengerName, setPassengerName] = useState('');
  const [birthday, setBirthday] = useState('');
  const [meal, setMeal] = useState<string>(MEAL_OPTIONS[0]);
  const [assistance, setAssistance] = useState<string[]>([]);
  const [transferId, setTransferId] = useState<string>('NONE');
  const [hotelId, setHotelId] = useState<string>('NONE');

  // Auth & Trips
  const [token, setToken] = useState(() => localStorage.getItem('ba2_cust_token') || '');
  const [userName, setUserName] = useState(() => localStorage.getItem('ba2_cust_name') || '');
  const [userEmail, setUserEmail] = useState(() => localStorage.getItem('ba2_cust_email') || '');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [showAuth, setShowAuth] = useState(false);
  const [consentMarketing, setConsentMarketing] = useState(false);
  const [trips, setTrips] = useState<SavedTrip[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('ba2_cust_trips') || '[]');
    } catch {
      return [];
    }
  });
  const [checkedInPnrs, setCheckedInPnrs] = useState<string[]>([]);

  // Smooth global scroll progress hairline + parallax hero & editorial chapter
  const { scrollYProgress: pageScroll } = useScroll();
  const smoothScroll = useSpring(pageScroll, { stiffness: 120, damping: 24, restDelta: 0.001 });
  const heroRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const heroBgY = useTransform(scrollYProgress, [0, 1], ['0%', '22%']);
  const heroBgScale = useTransform(scrollYProgress, [0, 1], [1.02, 1.12]);
  const heroTextY = useTransform(scrollYProgress, [0, 1], ['0%', '18%']);

  const storyRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: storyScroll } = useScroll({ target: storyRef, offset: ['start end', 'end start'] });
  const storyBgY = useTransform(storyScroll, [0, 1], ['-12%', '12%']);
  const storyTextY = useTransform(storyScroll, [0, 1], ['16%', '-16%']);

  const t = COPY[lang];

  async function refreshOperatingRoutes() {
    try {
      const res = await fetch(apiUrl('/public/flights/search?bookableOnly=1'));
      if (!res.ok) throw new Error('offline');
      const json = await res.json();
      const liveList: FlightResult[] = Array.isArray(json?.data?.flights) ? json.data.flights : [];
      setOperatingFlights(liveList);
      setBackendOnline(true);

      // Default fresh visitors straight onto a real bookable route & active date (zero empty landing search)
      if (!autoSelectedRouteRef.current) {
        const firstLive = liveList.find(
          (f) =>
            (!f.status || f.status === 'SCHEDULED' || f.status === 'DELAYED') &&
            f.seatsAvailable > 0 &&
            new Date(f.departureUtc).getTime() > Date.now()
        );
        if (firstLive) {
          autoSelectedRouteRef.current = true;
          const firstDate = formatAirportIsoDate(firstLive.departureUtc, firstLive.originIata);
          setOrigin(firstLive.originIata);
          setDestination(firstLive.destinationIata);
          setTravelDate(firstDate);
          setReturnDate(firstDate);
        }
      }
    } catch {
      setOperatingFlights([]);
      setBackendOnline(false);
    }
  }

  useEffect(() => {
    void refreshOperatingRoutes();
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        void refreshOperatingRoutes();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    localStorage.setItem('ba2_cust_trips', JSON.stringify(trips));
  }, [trips]);

  const isBookable = (f: FlightResult) =>
    (!f.status || f.status === 'SCHEDULED' || f.status === 'DELAYED') &&
    f.seatsAvailable > 0 &&
    new Date(f.departureUtc).getTime() > Date.now();
  const liveRoutePairs = Array.from(
    new Map(
      operatingFlights
        .filter(isBookable)
        .map((flight) => [`${flight.originIata}-${flight.destinationIata}`, flight])
    ).values()
  );
  const connectingRoutePairs = buildConnectingRouteSummaries(operatingFlights);
  const outboundAvailableDates = buildAvailableDatesMap(origin, destination, operatingFlights, cabinClass);
  const returnAvailableDates =
    tripType === 'ROUND_TRIP'
      ? buildAvailableDatesMap(destination, origin, operatingFlights, cabinClass)
      : {};
  const nearestDates =
    searched && flights.length === 0
      ? findNearestAvailableDates(origin, destination, operatingFlights, travelDate, 6, cabinClass)
      : [];
  // Dynamically merge any IATA published in Command Center so every live route is selectable
  const airportOptions = (() => {
    const known = new Set<string>(AIRPORTS.map((a) => a.iata));
    const extras: Array<{ iata: string; city: string; name: string }> = [];
    for (const f of operatingFlights) {
      for (const code of [f.originIata, f.destinationIata]) {
        if (code && !known.has(code)) {
          known.add(code);
          extras.push({ iata: code, city: code, name: `${code} Airport` });
        }
      }
    }
    return [...AIRPORTS, ...extras];
  })();
  const transfer = TRANSFER_OPTIONS.find((x) => x.id === transferId) ?? TRANSFER_OPTIONS[0];
  const hotel = HOTEL_OPTIONS.find((x) => x.id === hotelId) ?? HOTEL_OPTIONS[0];
  const isBirthdayMatch = Boolean(birthday && travelDate && birthday.slice(5, 10) === travelDate.slice(5, 10));
  const hotelSaving = hotel.publicPriceINR > hotel.ourPriceINR ? hotel.publicPriceINR - hotel.ourPriceINR : 0;

  async function runSearch(searchOrigin: string, searchDest: string, dateOverride?: string) {
    if (searchOrigin === searchDest) {
      setErrorMsg('Choose two different airports for your journey.');
      return;
    }
    const o = searchOrigin.trim().toUpperCase();
    const d = searchDest.trim().toUpperCase();
    const activeDate = dateOverride ?? travelDate;
    const effectiveReturnDate = returnDate < activeDate ? activeDate : returnDate;
    if (dateOverride) setTravelDate(dateOverride);
    if (tripType === 'ROUND_TRIP' && effectiveReturnDate !== returnDate) {
      setReturnDate(effectiveReturnDate);
    }

    const reqId = ++searchReqIdRef.current;
    setErrorMsg('');
    setNoticeMsg('');
    setSearched(true);
    setSelectedFlight(null);
    setSelectedReturnFlight(null);
    setSegmentSeats({});
    setSelectedSeat('');
    setOrigin(o);
    setDestination(d);
    setPage('flights');

    // 1. INSTANT (0ms) client-side search over live synced inventory (direct + 1-stop Indian hubs!)
    const instantOut = buildInstantOffers(o, d, activeDate, operatingFlights, cabinClass);
    const instantRet =
      tripType === 'ROUND_TRIP'
        ? buildInstantOffers(d, o, effectiveReturnDate, operatingFlights, cabinClass)
        : [];
    setFlights(instantOut);
    setReturnFlights(instantRet);
    setSyncingSearch(true);

    // 2. Parallel live backend reconciliation (single round-trip per leg, zero waterfall!)
    const toOffers = (json: { data?: { offers?: FlightOffer[]; flights?: FlightResult[] } }): FlightOffer[] =>
      Array.isArray(json?.data?.offers)
        ? json.data.offers
        : (json?.data?.flights ?? []).map((flight) => {
            const cabinFares = resolveLegCabinFares(flight);
            const q = cabinFares[cabinClass];
            return {
              offerId: flight._id,
              kind: 'NONSTOP' as const,
              stops: 0,
              viaHub: null,
              layoverMinutes: 0,
              elapsedMinutes: Math.round(
                (new Date(flight.arrivalUtc).getTime() - new Date(flight.departureUtc).getTime()) / 60_000
              ),
              seatsAvailable: flight.seatsAvailable,
              baseFareINR: q.baseFareINR,
              taxINR: q.taxINR,
              totalPriceWithTaxesINR: q.totalPriceWithTaxesINR,
              cabinFares,
              legs: [flight],
            };
          });

    try {
      const outQs = new URLSearchParams({ origin: o, destination: d, date: activeDate, cabin: cabinClass });
      const fetches: Array<Promise<Response>> = [fetch(apiUrl(`/public/flights/search?${outQs.toString()}`))];
      if (tripType === 'ROUND_TRIP') {
        const retQs = new URLSearchParams({ origin: d, destination: o, date: effectiveReturnDate, cabin: cabinClass });
        fetches.push(fetch(apiUrl(`/public/flights/search?${retQs.toString()}`)));
      }
      const responses = await Promise.all(fetches);
      if (reqId !== searchReqIdRef.current) return;

      const outJson = (await responses[0].json().catch(() => ({}))) as {
        error?: string;
        data?: { offers?: FlightOffer[]; flights?: FlightResult[] };
      };
      if (!responses[0].ok) throw new Error(outJson.error || 'Unable to reach flight schedule service.');
      setFlights(toOffers(outJson));

      if (tripType === 'ROUND_TRIP' && responses[1]) {
        const retJson = (await responses[1].json().catch(() => ({}))) as {
          error?: string;
          data?: { offers?: FlightOffer[]; flights?: FlightResult[] };
        };
        if (!responses[1].ok) throw new Error(retJson.error || 'Unable to check return flight schedule.');
        setReturnFlights(toOffers(retJson));
      } else {
        setReturnFlights([]);
      }
    } catch (err) {
      if (reqId === searchReqIdRef.current && instantOut.length === 0) {
        setErrorMsg((err as Error).message);
      }
    } finally {
      if (reqId === searchReqIdRef.current) {
        setSyncingSearch(false);
      }
    }
  }

  function searchLiveRoute(routeOrigin: string, routeDestination: string, dateHint?: string) {
    let firstDate = dateHint;
    if (!firstDate) {
      const match = operatingFlights.find(
        (f) =>
          f.originIata === routeOrigin &&
          f.destinationIata === routeDestination &&
          isBookable(f)
      );
      firstDate = match ? formatAirportIsoDate(match.departureUtc, match.originIata) : undefined;
      if (!firstDate) {
        const conn = connectingRoutePairs.find(
          (c) => c.originIata === routeOrigin && c.destinationIata === routeDestination
        );
        firstDate = conn?.firstDate;
      }
    }
    if (firstDate && returnDate < firstDate) {
      setReturnDate(firstDate);
    }
    void runSearch(routeOrigin, routeDestination, firstDate);
  }

  async function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runSearch(origin, destination);
  }

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const path = authMode === 'login' ? '/auth/login' : '/auth/register';
      const body =
        authMode === 'login'
          ? { email: userEmail, password }
          : { email: userEmail, password, fullName, consentMarketing };
      const res = await fetch(apiUrl(path), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Authentication failed.');
      localStorage.setItem('ba2_cust_token', json.token);
      localStorage.setItem('ba2_cust_name', json.user.fullName);
      localStorage.setItem('ba2_cust_email', json.user.email);
      setToken(json.token);
      setUserName(json.user.fullName);
      setUserEmail(json.user.email);
      setPassengerName((prev) => prev.trim() || json.user.fullName);
      setShowAuth(false);
      setNoticeMsg(`Welcome, ${json.user.fullName}. Continuing right where you left off.`);
      // Resume flight selection right where the user stopped when they clicked "Select Flight"!
      if (pendingSelectRef.current) {
        const pending = pendingSelectRef.current;
        pendingSelectRef.current = null;
        if (pending.kind === 'OUTBOUND') {
          setSelectedFlight(pending.offer);
        } else {
          setSelectedReturnFlight(pending.offer);
        }
        setCheckoutStep('PASSENGER');
      } else if (pendingReserveRef.current) {
        pendingReserveRef.current = false;
        void confirmReservation(json.token, json.user.email, passengerName.trim() || json.user.fullName);
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }

  function signOut() {
    localStorage.removeItem('ba2_cust_token');
    localStorage.removeItem('ba2_cust_name');
    localStorage.removeItem('ba2_cust_email');
    setToken('');
    setUserName('');
  }

  function toggleAssistance(item: string) {
    setAssistance((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]));
  }

  async function confirmReservation(tokenOverride?: string, emailOverride?: string, nameOverride?: string) {
    if (!selectedFlight) return;
    setCheckoutError('');
    if (tripType === 'ROUND_TRIP' && !selectedReturnFlight) {
      setCheckoutError('Please select a return flight to complete your Round Trip booking, or switch to One Way.');
      return;
    }
    const activeName = (nameOverride ?? passengerName).trim() || userName || '';
    if (activeName.length < 2) {
      setCheckoutStep('PASSENGER');
      setCheckoutError('Please enter passenger full name (at least 2 characters) as shown on passport.');
      return;
    }
    const activeToken = tokenOverride ?? token;
    if (!activeToken) {
      pendingReserveRef.current = true;
      setShowAuth(true);
      setNoticeMsg('Sign in or create an account — your reservation will complete automatically right after.');
      return;
    }
    const activeEmail = emailOverride ?? (userEmail || 'passenger@bharatairlines.in');
    const fallbackSeatForModel = (model?: string) => {
      const m = (model || '').toUpperCase();
      const narrow = m.includes('A320') || m.includes('A321') || m.includes('B737');
      if (cabinClass === 'BUSINESS') return narrow ? '1A' : '2K';
      if (cabinClass === 'PREMIUM_ECONOMY') return narrow ? '6A' : '11H';
      return narrow ? '12A' : '21A';
    };
    const outSeatMap: Record<string, string> = {};
    const outModelMap: Record<string, string> = {};
    selectedFlight.legs.forEach((leg, idx) => {
      outModelMap[leg.flightNumber] = leg.aircraftModel;
      outSeatMap[leg.flightNumber] =
        segmentSeats[leg._id] ||
        (idx === 0 ? selectedSeat : '') ||
        fallbackSeatForModel(leg.aircraftModel);
    });
    const chosenSeat = outSeatMap[selectedFlight.legs[0].flightNumber];

    setBusy(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const outRes = await fetch(apiUrl('/bookings'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
          'Idempotency-Key': makeIdempotencyKey('book-out'),
        },
        body: JSON.stringify({
          flightScheduleIds: selectedFlight.legs.map((leg) => leg._id),
          cabinClass,
          customerEmail: activeEmail,
          passengers: [{ fullName: activeName, specialAssistance: assistance, seatNumber: chosenSeat }],
        }),
      });
      const outJson = await outRes.json();
      if (outRes.status === 401) {
        localStorage.removeItem('ba2_cust_token');
        setToken('');
        pendingReserveRef.current = true;
        setShowAuth(true);
        throw new Error('Your session expired. Please sign in to complete your reservation.');
      }
      if (!outRes.ok) throw new Error(outJson.error || 'Outbound booking failed.');

      const extrasINR = transfer.priceINR + hotel.ourPriceINR;
      const newTrips: SavedTrip[] = [
        {
          pnr: outJson.data.pnr,
          flightNumber: outJson.data.flightNumber,
          originIata: outJson.data.originIata,
          destinationIata: outJson.data.destinationIata,
          segments: outJson.data.segments,
          aircraftModel: selectedFlight.legs[0].aircraftModel,
          segmentModels: outModelMap,
          cabinClass,
          seatNumber: chosenSeat,
          segmentSeats: outSeatMap,
          passengerName: activeName,
          baseFareINR: outJson.data.baseFareINR,
          taxINR: outJson.data.taxINR,
          extrasINR,
          totalINR: outJson.data.totalINR + extrasINR,
          paymentStatus: outJson.data.paymentStatus,
          ticketStatus: outJson.data.ticketStatus,
          meal,
          specialAssistance: assistance,
          transferLabel: transfer.id !== 'NONE' ? transfer.label : undefined,
          hotelName: hotel.id !== 'NONE' ? hotel.name : undefined,
        },
      ];

      // Real second backend booking for Round Trip return leg
      if (tripType === 'ROUND_TRIP' && selectedReturnFlight) {
        const retSeatMap: Record<string, string> = {};
        const retModelMap: Record<string, string> = {};
        selectedReturnFlight.legs.forEach((leg) => {
          retModelMap[leg.flightNumber] = leg.aircraftModel;
          retSeatMap[leg.flightNumber] = segmentSeats[leg._id] || fallbackSeatForModel(leg.aircraftModel);
        });
        const retPrimarySeat = retSeatMap[selectedReturnFlight.legs[0].flightNumber];

        const retRes = await fetch(apiUrl('/bookings'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
            'Idempotency-Key': makeIdempotencyKey('book-ret'),
          },
          body: JSON.stringify({
            flightScheduleIds: selectedReturnFlight.legs.map((leg) => leg._id),
            cabinClass,
            customerEmail: activeEmail,
            passengers: [{ fullName: activeName, specialAssistance: assistance, seatNumber: retPrimarySeat }],
          }),
        });
        const retJson = await retRes.json();
        if (!retRes.ok) {
          // Roll back outbound seat if return leg fails so we never leave a broken half-booked Round Trip
          await fetch(apiUrl(`/bookings/${outJson.data.pnr}/cancel`), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeToken}`,
              'Idempotency-Key': makeIdempotencyKey('rollback-out'),
            },
          });
          throw new Error(retJson.error || 'Return flight booking failed. Outbound seat was released.');
        }
        newTrips.push({
          pnr: retJson.data.pnr,
          flightNumber: retJson.data.flightNumber,
          originIata: retJson.data.originIata,
          destinationIata: retJson.data.destinationIata,
          segments: retJson.data.segments,
          aircraftModel: selectedReturnFlight.legs[0].aircraftModel,
          segmentModels: retModelMap,
          cabinClass,
          seatNumber: retPrimarySeat,
          segmentSeats: retSeatMap,
          passengerName: activeName,
          baseFareINR: retJson.data.baseFareINR,
          taxINR: retJson.data.taxINR,
          extrasINR: 0,
          totalINR: retJson.data.totalINR,
          paymentStatus: retJson.data.paymentStatus,
          ticketStatus: retJson.data.ticketStatus,
          meal,
          specialAssistance: assistance,
        });
      }

      setTrips((prev) => [...newTrips, ...prev]);
      setSelectedFlight(null);
      setSelectedReturnFlight(null);
      setCheckoutStep('PASSENGER');
      setSelectedSeat('');
      setSegmentSeats({});
      setPage('trips');
      void refreshOperatingRoutes();
      setNoticeMsg(
        newTrips.length === 2
          ? `Round Trip reserved: Outbound ${newTrips[0].pnr} (${newTrips[0].flightNumber}) & Return ${newTrips[1].pnr} (${newTrips[1].flightNumber}) · Seat ${chosenSeat}. Complete payment below.`
          : `Reservation confirmed under reference ${newTrips[0].pnr} · Seat ${chosenSeat}. Complete payment below to issue your ticket.`
      );
    } catch (err) {
      setCheckoutError((err as Error).message);
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function payTrip(pnr: string) {
    if (!token) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await fetch(apiUrl(`/bookings/${pnr}/pay`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': makeIdempotencyKey('pay'),
        },
        body: JSON.stringify({ simulateOutcome: 'SUCCESS' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Payment failed.');
      const existing = trips.find((tr) => tr.pnr === pnr);
      setTrips((prev) =>
        prev.map((tr) => (tr.pnr === pnr ? { ...tr, paymentStatus: json.data.paymentStatus, ticketStatus: json.data.ticketStatus } : tr))
      );
      if (existing) {
        const paidTrip: SavedTrip = {
          ...existing,
          paymentStatus: json.data.paymentStatus,
          ticketStatus: json.data.ticketStatus,
        };
        const firstSeg = paidTrip.segments?.[0] || {
          flightNumber: paidTrip.flightNumber,
          originIata: paidTrip.originIata,
          destinationIata: paidTrip.destinationIata,
        };
        setCheckedInPnrs((prev) => (prev.includes(pnr) ? prev : [...prev, pnr]));
        setIssuedBoardingPass({ trip: paidTrip, segment: firstSeg });
      }
      setNoticeMsg(`Payment complete. Boarding pass issued for reference ${pnr}.`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelTrip(pnr: string) {
    if (!token) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await fetch(apiUrl(`/bookings/${pnr}/cancel`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': makeIdempotencyKey('cancel'),
        },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Cancellation failed.');
      setTrips((prev) =>
        prev.map((tr) => (tr.pnr === pnr ? { ...tr, paymentStatus: json.data.paymentStatus, ticketStatus: json.data.ticketStatus } : tr))
      );
      void refreshOperatingRoutes();
      setNoticeMsg(`Reference ${pnr} cancelled and seat returned to live availability.`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function logoutAllDevices() {
    if (!token) return;
    try {
      await fetch(apiUrl('/auth/logout-all'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Ignore network error during sign-out cleanup
    }
    signOut();
    setPage('home');
    setNoticeMsg('Signed out from all devices.');
  }

  const navLinks: Array<{ key: PageKey; label: string }> = [
    { key: 'home', label: 'Home' },
    { key: 'flights', label: 'Book' },
    { key: 'trips', label: `My Trips${trips.length ? ` (${trips.length})` : ''}` },
    { key: 'corporate', label: 'Corporate' },
    { key: 'loyalty', label: 'Loyalty' },
    { key: 'offers', label: 'Layovers' },
    { key: 'help', label: 'Help' },
  ];

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <BrandSplashLoader />
      {/* Hairline Champagne Scroll Progress Bar */}
      {!reduceMotion && (
        <motion.div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            height: 2.5,
            background: 'linear-gradient(90deg, #0A2E2A 0%, #14493F 45%, #C8A96A 100%)',
            transformOrigin: '0% 50%',
            scaleX: smoothScroll,
            zIndex: 80,
          }}
        />
      )}
      {showCabinTour && <CabinTourModal onClose={() => setShowCabinTour(false)} />}
      {issuedBoardingPass && (
        <BoardingPassModal
          pnr={issuedBoardingPass.trip.pnr}
          passengerName={issuedBoardingPass.trip.passengerName}
          flightNumber={issuedBoardingPass.segment.flightNumber}
          originIata={issuedBoardingPass.segment.originIata}
          destinationIata={issuedBoardingPass.segment.destinationIata}
          cabinClass={issuedBoardingPass.trip.cabinClass}
          seatNumber={
            issuedBoardingPass.trip.segmentSeats?.[issuedBoardingPass.segment.flightNumber] ||
            issuedBoardingPass.trip.seatNumber
          }
          departureUtc={issuedBoardingPass.segment.departureUtc}
          arrivalUtc={issuedBoardingPass.segment.arrivalUtc}
          aircraftModel={
            issuedBoardingPass.segment.aircraftModel ||
            issuedBoardingPass.trip.segmentModels?.[issuedBoardingPass.segment.flightNumber] ||
            issuedBoardingPass.trip.aircraftModel
          }
          onClose={() => setIssuedBoardingPass(null)}
        />
      )}
      {showExperience && (
        <Suspense fallback={null}>
          <FlightExperienceModal
            onClose={() => setShowExperience(false)}
            onBookNow={() => {
              setShowExperience(false);
              setPage('flights');
            }}
          />
        </Suspense>
      )}
      {page === 'home' && <AviationCompassHUD reduceMotion={reduceMotion} />}

      {/* Clean White Airline Header — single sleek row on desktop */}
      <header
        style={{
          background: 'rgba(255,255,255,0.94)',
          backdropFilter: 'blur(14px)',
          borderBottom: '1px solid var(--border)',
          position: 'sticky',
          top: 0,
          zIndex: 50,
        }}
      >
        <div style={{ maxWidth: 1320, margin: '0 auto', padding: '10px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            onClick={() => setPage('home')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'baseline', gap: 6, padding: 0, whiteSpace: 'nowrap', flexShrink: 0 }}
          >
            <span className="brand-hindi" style={{ fontSize: 26, color: 'var(--brand)', lineHeight: 1 }}>भारत</span>
            <span style={{ letterSpacing: '0.22em', fontSize: 10.5, fontWeight: 700, color: 'var(--accent)' }}>AIRLINES</span>
          </button>

          <nav aria-label="Main navigation" style={{ display: 'flex', gap: 2, flexWrap: 'nowrap', overflowX: 'auto', minWidth: 0 }}>
            {navLinks.map((n) => (
              <button key={n.key} type="button" onClick={() => setPage(n.key)} className={`nav-btn ${page === n.key ? 'active' : ''}`} style={{ whiteSpace: 'nowrap', padding: '6px 10px', fontSize: 13 }}>
                {n.label}
              </button>
            ))}
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <div className="hide-mobile" style={{ display: 'flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
              {(['en', 'hi', 'gu'] as Lang[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  style={{
                    border: 'none',
                    padding: '4px 7px',
                    fontSize: 10.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: lang === code ? 'var(--brand)' : '#FFFFFF',
                    color: lang === code ? '#FFFFFF' : 'var(--ink-secondary)',
                  }}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setShowExperience(true)} className="btn-outline hide-mobile" style={{ padding: '5px 10px', fontSize: 11.5, borderColor: 'var(--accent)', color: 'var(--brand)', display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
              <Sparkles size={12} color="var(--accent)" /> Experience
            </button>
            <button type="button" onClick={() => setShowCabinTour(true)} className="btn-outline hide-mobile" style={{ padding: '5px 10px', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
              <Armchair size={13} /> Cabins
            </button>
            <button type="button" onClick={() => setReduceMotion((v) => !v)} className="btn-outline hide-mobile" style={{ padding: '5px 9px', fontSize: 11, whiteSpace: 'nowrap' }}>
              {reduceMotion ? 'Motion Off' : 'Motion On'}
            </button>
            {token ? (
              <button type="button" onClick={() => setPage('profile')} className="btn-outline" style={{ padding: '5px 11px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                <User size={13} /> {userName.split(' ')[0]}
              </button>
            ) : (
              <button type="button" onClick={() => setShowAuth((s) => !s)} className="btn-primary" style={{ padding: '6px 13px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                <User size={13} /> Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Sign In Drawer (with contextual resume message) */}
      {showAuth && !token && (
        <div style={{ maxWidth: 1240, width: '100%', margin: '16px auto 0', padding: '0 24px' }}>
          <section className="surface-card" style={{ borderColor: 'var(--accent)', boxShadow: 'var(--shadow-lg)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 8 }}>
              <h2 style={{ fontSize: 24, margin: 0 }}>{authMode === 'login' ? 'Sign in to Bharat Airlines' : 'Create your account'}</h2>
              <button type="button" className="btn-outline" style={{ fontSize: 12, padding: '5px 10px' }} onClick={() => { pendingSelectRef.current = null; pendingReserveRef.current = false; setShowAuth(false); }}>
                Close
              </button>
            </div>
            {pendingSelectRef.current && (
              <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--brand)', fontWeight: 600 }}>
                Sign in or create an account to continue booking {pendingSelectRef.current.offer.legs.map((l) => l.flightNumber).join(' / ')} ({cabinClass.replace('_', ' ')}). Your journey will resume immediately after.
              </p>
            )}
            <form onSubmit={handleAuth} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
              {authMode === 'register' && (
                <input className="input" placeholder="Full Name (as in passport)" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
              )}
              <input className="input" type="email" placeholder="Email address" value={userEmail} onChange={(e) => setUserEmail(e.target.value)} required />
              <input className="input" type="password" placeholder="Password (min 8 chars)" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="submit" className="btn-primary">{authMode === 'login' ? 'Sign In & Continue' : 'Create Account & Continue'}</button>
            </form>
            <button type="button" onClick={() => setAuthMode((m) => (m === 'login' ? 'register' : 'login'))} className="btn-outline" style={{ marginTop: 10, fontSize: 12 }}>
              {authMode === 'login' ? 'New guest? Create an account' : 'Already registered? Sign in'}
            </button>
          </section>
        </div>
      )}

      {/* HOME: Full-bleed Parallax Hero + Glass Search Card */}
      {page === 'home' && (
        <>
          <section
            ref={heroRef}
            style={{
              position: 'relative',
              minHeight: 540,
              display: 'flex',
              alignItems: 'center',
              overflow: 'hidden',
              background: '#1C0E22',
            }}
          >
            <motion.img
              src="/cabins/b787_mood_cabin.jpg"
              alt="Bharat Airlines widebody cabin"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '120%',
                objectFit: 'cover',
                objectPosition: 'center',
                y: reduceMotion ? 0 : heroBgY,
                scale: reduceMotion ? 1 : heroBgScale,
              }}
            />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(105deg, rgba(22,10,27,0.86) 0%, rgba(22,10,27,0.58) 52%, rgba(22,10,27,0.28) 100%)',
              }}
            />

            <div style={{ position: 'relative', zIndex: 2, maxWidth: 1240, width: '100%', margin: '0 auto', padding: '56px 24px' }}>
              <motion.div style={{ maxWidth: 640, color: '#FFFFFF', y: reduceMotion ? 0 : heroTextY }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.14em',
                    textTransform: 'uppercase',
                    color: '#E5CFA0',
                    marginBottom: 14,
                  }}
                >
                  <Sparkles size={13} /> {t.tagline}
                </span>
                <h1 style={{ fontSize: 'clamp(40px, 5vw, 62px)', lineHeight: 1.04, color: '#FFFFFF' }}>{t.heroTitle}</h1>
                <p style={{ fontSize: 16, lineHeight: 1.6, color: 'rgba(255,255,255,0.88)', marginTop: 14, maxWidth: 540 }}>
                  {t.heroSubtitle}
                </p>
                <div style={{ marginTop: 22 }}>
                  <button
                    type="button"
                    onClick={() => setShowExperience(true)}
                    style={{
                      background: 'rgba(255,255,255,0.14)',
                      backdropFilter: 'blur(8px)',
                      color: '#F5E5BE',
                      border: '1px solid rgba(212,176,115,0.75)',
                      borderRadius: 999,
                      padding: '10px 22px',
                      fontSize: 12,
                      fontWeight: 700,
                      letterSpacing: '0.14em',
                      textTransform: 'uppercase',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Sparkles size={14} /> Enter Experience
                  </button>
                </div>
              </motion.div>

              {/* Floating White Glass Search Widget */}
              <div className="hero-glass" style={{ marginTop: 32, padding: 22 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {(['ONE_WAY', 'ROUND_TRIP'] as const).map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setTripType(type)}
                        style={{
                          border: 'none',
                          borderRadius: 999,
                          padding: '6px 14px',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                          background: tripType === type ? 'var(--brand)' : 'var(--bg-subtle)',
                          color: tripType === type ? '#FFFFFF' : 'var(--ink-secondary)',
                        }}
                      >
                        {type === 'ONE_WAY' ? 'One Way' : 'Round Trip'}
                      </button>
                    ))}
                  </div>

                  {/* Live backend route sync indicator */}
                  <span className={backendOnline ? 'pill pill-success' : 'pill'}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: backendOnline ? 'var(--success)' : 'var(--danger)' }} />
                    {backendOnline
                      ? `${liveRoutePairs.length} live city pair${liveRoutePairs.length === 1 ? '' : 's'} synced`
                      : 'Schedule service offline'}
                  </span>
                </div>

                <form
                  onSubmit={handleSearchSubmit}
                  style={{
                    display: 'grid',
                    gridTemplateColumns:
                      tripType === 'ROUND_TRIP'
                        ? 'minmax(145px, 1.15fr) 38px minmax(145px, 1.15fr) minmax(138px, 1fr) minmax(138px, 1fr) minmax(150px, 1.05fr) auto'
                        : 'minmax(155px, 1.2fr) 38px minmax(155px, 1.2fr) minmax(150px, 1fr) minmax(160px, 1.05fr) auto',
                    gap: 10,
                    alignItems: 'end',
                  }}
                >
                  <div>
                    <label htmlFor="home-origin" className="field-label">From</label>
                    <select id="home-origin" className="input" style={{ height: 44 }} value={origin} onChange={(e) => setOrigin(e.target.value)}>
                      {airportOptions.map((a) => <option key={a.iata} value={a.iata}>{a.iata} — {a.city}</option>)}
                    </select>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 44 }}>
                    <motion.button
                      type="button"
                      whileHover={reduceMotion ? undefined : { rotate: 180 }}
                      transition={{ duration: 0.28 }}
                      className="btn-outline"
                      style={{ height: 36, width: 36, padding: 0, display: 'grid', placeItems: 'center', borderRadius: '50%' }}
                      aria-label="Swap origin and destination"
                      onClick={() => { setOrigin(destination); setDestination(origin); }}
                    >
                      <ArrowLeftRight size={14} color="var(--accent)" />
                    </motion.button>
                  </div>
                  <div>
                    <label htmlFor="home-dest" className="field-label">To</label>
                    <select id="home-dest" className="input" style={{ height: 44 }} value={destination} onChange={(e) => setDestination(e.target.value)}>
                      {airportOptions.map((a) => <option key={a.iata} value={a.iata}>{a.iata} — {a.city}</option>)}
                    </select>
                  </div>
                  <FareCalendarPicker
                    label="Departure"
                    value={travelDate}
                    onChange={(d) => {
                      setTravelDate(d);
                      if (returnDate < d) setReturnDate(d);
                    }}
                    origin={origin}
                    destination={destination}
                    availableFaresByDate={outboundAvailableDates}
                    cabinMultiplier={1}
                    reduceMotion={reduceMotion}
                  />
                  {tripType === 'ROUND_TRIP' && (
                    <FareCalendarPicker
                      label="Return"
                      value={returnDate}
                      onChange={setReturnDate}
                      origin={destination}
                      destination={origin}
                      availableFaresByDate={returnAvailableDates}
                      cabinMultiplier={1}
                      reduceMotion={reduceMotion}
                    />
                  )}
                  <div>
                    <label htmlFor="home-cabin" className="field-label">Cabin Class</label>
                    <select id="home-cabin" className="input" style={{ height: 44 }} value={cabinClass} onChange={(e) => setCabinClass(e.target.value as FareClass)}>
                      {FARE_FAMILIES.map((f) => <option key={f.key} value={f.key}>{f.name}</option>)}
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="btn-primary"
                    style={{ height: 44, padding: '0 22px', whiteSpace: 'nowrap', display: 'inline-flex', justifyContent: 'center', alignItems: 'center', gap: 8 }}
                  >
                    <Search size={15} /> {t.searchBtn}
                  </button>
                </form>

                <LiveRouteShortcuts
                  routes={liveRoutePairs}
                  connections={connectingRoutePairs}
                  online={backendOnline}
                  onSelect={(routeOrigin, routeDestination, dateHint) => searchLiveRoute(routeOrigin, routeDestination, dateHint)}
                />
              </div>
            </div>
          </section>

          <main style={{ maxWidth: 1240, width: '100%', margin: '0 auto', padding: '56px 24px', display: 'grid', gap: 56 }}>
            {/* Chapter Navigation Strip (CZARD-inspired horology index) */}
            <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 18, paddingBottom: 16, borderBottom: '1px solid var(--border)', fontSize: 11, fontWeight: 700, letterSpacing: '0.18em', color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
              <a href="#chapter-routes" style={{ color: 'inherit', textDecoration: 'none' }}>01 · Destinations</a>
              <a href="#chapter-craft" style={{ color: 'inherit', textDecoration: 'none' }}>02 · Craft</a>
              <a href="#chapter-cabins" style={{ color: 'inherit', textDecoration: 'none' }}>03 · Cabins</a>
              <a href="#chapter-tools" style={{ color: 'inherit', textDecoration: 'none' }}>04 · Tools</a>
            </div>

            {/* Featured Destinations Grid (live fares vs planned status) */}
            <div id="chapter-routes">
              <FeaturedDestinations
                operatingFlights={operatingFlights}
                reduceMotion={reduceMotion}
                onBookRoute={(o, d) => searchLiveRoute(o, d)}
              />
            </div>

            {/* Full-Bleed Editorial Parallax Story Band (CZARD-inspired craft) */}
            <section
              id="chapter-craft"
              ref={storyRef}
              style={{
                position: 'relative',
                minHeight: 380,
                borderRadius: 22,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: '48px 28px',
                background: '#1B0E20',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <motion.img
                src="/cabins/a350_business.jpg"
                alt="Bharat Airlines Business Suite craftsmanship"
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '130%',
                  objectFit: 'cover',
                  y: reduceMotion ? 0 : storyBgY,
                }}
              />
              <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle, rgba(22,10,27,0.56) 0%, rgba(22,10,27,0.84) 100%)' }} />
              <motion.div style={{ position: 'relative', zIndex: 2, maxWidth: 680, color: '#FFFFFF', y: reduceMotion ? 0 : storyTextY }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.24em', textTransform: 'uppercase', color: '#E5CFA0', marginBottom: 12 }}>
                  Chapter II · Precision in Every Mile
                </div>
                <h2 style={{ fontSize: 'clamp(34px, 4.2vw, 52px)', color: '#FFFFFF', lineHeight: 1.08 }}>
                  Crafted for the Long Horizon
                </h2>
                <div style={{ width: 64, height: 1.5, background: '#9E7C3B', margin: '18px auto' }} />
                <p style={{ fontSize: 15, color: 'rgba(255,255,255,0.86)', lineHeight: 1.7, margin: '0 auto 22px' }}>
                  Every cabin seat, regional meal, lounge hour, and fare rule is engineered with transparent pricing and warm Indian hospitality — no surprises at checkout.
                </p>
                <button type="button" className="btn-outline" style={{ background: 'rgba(255,255,255,0.95)', borderColor: '#E5CFA0' }} onClick={() => setShowCabinTour(true)}>
                  Explore Cabin Craftsmanship
                </button>
              </motion.div>
            </section>

            {/* Real Cabin Experience Cards */}
            <section id="chapter-cabins">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', flexWrap: 'wrap', gap: 12, marginBottom: 22 }}>
                <div>
                  <div className="pill pill-accent" style={{ marginBottom: 8 }}>The Fleet &amp; Cabins</div>
                  <h2 style={{ fontSize: 38 }}>Designed for Calm, Long-Haul Comfort</h2>
                </div>
                <button type="button" className="btn-outline" onClick={() => setShowCabinTour(true)}>
                  Explore All Cabin Specs
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 20 }}>
                {CABIN_SHOWCASE.map((c) => (
                  <motion.article
                    key={c.key}
                    className="cabin-card"
                    initial={reduceMotion ? false : { opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.25 }}
                    transition={{ duration: 0.45 }}
                    onClick={() => { setCabinClass(c.key); setShowCabinTour(true); }}
                    style={{ cursor: 'pointer' }}
                  >
                    <img src={c.image} alt={`${c.title} interior`} />
                    <div style={{ padding: 20 }}>
                      <h3 style={{ fontSize: 24 }}>{c.title}</h3>
                      <p style={{ fontSize: 13, color: 'var(--ink-secondary)', margin: '6px 0 0', lineHeight: 1.5 }}>{c.subtitle}</p>
                    </div>
                  </motion.article>
                ))}
              </div>
            </section>

            {/* Bharat Signature Pillars */}
            <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 18 }}>
              <article className="surface-card">
                <Car size={22} color="var(--accent)" />
                <h3 style={{ fontSize: 22, marginTop: 12 }}>Door-to-Door Journeys</h3>
                <p style={{ fontSize: 14, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>Combine airport taxis, shared intercity coaches, and verified hotels with real public price comparisons.</p>
              </article>
              <article className="surface-card">
                <Luggage size={22} color="var(--accent)" />
                <h3 style={{ fontSize: 22, marginTop: 12 }}>Transparent Pricing</h3>
                <p style={{ fontSize: 14, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>Every fare displays taxes, baggage allowance, and refund conditions clearly before payment.</p>
              </article>
              <article className="surface-card">
                <Accessibility size={22} color="var(--accent)" />
                <h3 style={{ fontSize: 22, marginTop: 12 }}>Help Me Travel</h3>
                <p style={{ fontSize: 14, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>Dedicated assistance for families, senior travellers, wheelchair support, and first-time international guests.</p>
              </article>
            </section>

            {/* Self-Service Tools (EK / SQ / QR / EY inspired) */}
            <div id="chapter-tools">
              <CustomerToolsSection />
            </div>

            {/* Journey Companion Strip */}
            <section className="surface-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 14 }}>
                <h2 style={{ fontSize: 28 }}>Your End-to-End Journey Companion</h2>
                <span className="pill"><CalendarDays size={12} /> Live updates from booking to arrival</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {JOURNEY_STEPS.map((step) => (
                  <span key={step} className="pill">
                    <CheckCircle2 size={13} color="var(--success)" /> {step}
                  </span>
                ))}
              </div>
            </section>
          </main>
        </>
      )}

      {/* INNER PAGES */}
      {page !== 'home' && (
        <main style={{ maxWidth: 1240, width: '100%', margin: '0 auto', padding: '28px 24px', flex: 1 }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={page}
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
            >
          {errorMsg && <div className="surface-card" role="alert" style={{ borderColor: 'var(--danger)', background: 'var(--danger-bg)', color: 'var(--danger)', marginBottom: 18, padding: 14, fontSize: 14 }}>{errorMsg}</div>}
          {noticeMsg && <div className="surface-card" role="status" style={{ borderColor: '#B7DEC9', background: 'var(--success-bg)', color: 'var(--success)', marginBottom: 18, padding: 14, fontSize: 14 }}>{noticeMsg}</div>}

          {page === 'flights' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <section className="surface-card">
                <div role="group" aria-label="Trip type" style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                  {(['ONE_WAY', 'ROUND_TRIP'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      className={tripType === type ? 'btn-primary' : 'btn-outline'}
                      onClick={() => {
                        setTripType(type);
                        setSelectedFlight(null);
                        setSelectedReturnFlight(null);
                        setSearched(false);
                      }}
                    >
                      {type === 'ONE_WAY' ? 'One Way' : 'Round Trip'}
                    </button>
                  ))}
                </div>
                <form onSubmit={handleSearchSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 12, alignItems: 'end' }}>
                  <div>
                    <label className="field-label">From</label>
                    <select className="input" value={origin} onChange={(e) => setOrigin(e.target.value)}>
                      {airportOptions.map((a) => <option key={a.iata} value={a.iata}>{a.iata} — {a.city}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">To</label>
                    <select className="input" value={destination} onChange={(e) => setDestination(e.target.value)}>
                      {airportOptions.map((a) => <option key={a.iata} value={a.iata}>{a.iata} — {a.city}</option>)}
                    </select>
                  </div>
                  <FareCalendarPicker
                    label="Departure"
                    value={travelDate}
                    onChange={(d) => {
                      setTravelDate(d);
                      if (returnDate < d) setReturnDate(d);
                    }}
                    origin={origin}
                    destination={destination}
                    availableFaresByDate={outboundAvailableDates}
                    cabinMultiplier={1}
                    reduceMotion={reduceMotion}
                  />
                  {tripType === 'ROUND_TRIP' && (
                    <FareCalendarPicker
                      label="Return"
                      value={returnDate}
                      onChange={setReturnDate}
                      origin={destination}
                      destination={origin}
                      availableFaresByDate={returnAvailableDates}
                      cabinMultiplier={1}
                      reduceMotion={reduceMotion}
                    />
                  )}
                  <div>
                    <label className="field-label">Cabin</label>
                    <select className="input" value={cabinClass} onChange={(e) => setCabinClass(e.target.value as FareClass)}>
                      {FARE_FAMILIES.map((f) => <option key={f.key} value={f.key}>{f.name}</option>)}
                    </select>
                  </div>
                  <button type="submit" className="btn-primary" style={{ height: 43 }} disabled={busy}>
                    {busy ? 'Searching...' : t.searchBtn}
                  </button>
                </form>

                <LiveRouteShortcuts
                  routes={liveRoutePairs}
                  connections={connectingRoutePairs}
                  online={backendOnline}
                  onSelect={(routeOrigin, routeDestination, dateHint) => searchLiveRoute(routeOrigin, routeDestination, dateHint)}
                />
              </section>

              {/* Empty state: strictly honest, with smart Nearest Available Dates shortcuts */}
              {searched && !syncingSearch && !errorMsg && flights.length === 0 && (
                <section className="surface-card" style={{ textAlign: 'center', padding: 40, display: 'grid', gap: 14, justifyItems: 'center' }}>
                  <Plane size={30} color="var(--accent)" />
                  <div>
                    <h2 style={{ fontSize: 26 }}>{t.noFlights}</h2>
                    <p style={{ fontSize: 14, color: 'var(--ink-secondary)', marginTop: 6 }}>
                      {nearestDates.length > 0
                        ? `No flight on ${travelDate}, but ${origin} → ${destination} operates on these nearby dates:`
                        : 'Only routes actively published in the Bharat Airlines Command Center can be booked.'}
                    </p>
                  </div>
                  {nearestDates.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                      {nearestDates.map((nd) => (
                        <button
                          key={nd.date}
                          type="button"
                          className="btn-outline"
                          style={{ fontSize: 12, padding: '8px 14px' }}
                          onClick={() => void runSearch(origin, destination, nd.date)}
                        >
                          {nd.date} · ₹{nd.minFareINR.toLocaleString('en-IN')} {nd.stops > 0 && nd.viaHub ? `(via ${nd.viaHub})` : '(Nonstop)'}
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Live Flight Results */}
              {flights.length > 0 && !(selectedFlight && (tripType === 'ONE_WAY' || selectedReturnFlight)) && (
                <section style={{ display: 'grid', gap: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <h3 style={{ fontSize: 22 }}>
                      {tripType === 'ROUND_TRIP' ? 'Step 1 — Select Outbound Itinerary' : 'Available Itineraries'} ({origin} → {destination})
                    </h3>
                    {syncingSearch && <span className="pill" style={{ fontSize: 11 }}>Syncing live seats…</span>}
                  </div>
                  {flights.map((offer) => (
                    <FlightOfferCard
                      key={offer.offerId}
                      offer={offer}
                      selected={selectedFlight?.offerId === offer.offerId}
                      activeCabin={cabinClass}
                      onSelectCabin={setCabinClass}
                      actionLabel={tripType === 'ROUND_TRIP' ? 'Select Outbound' : 'Select Flight'}
                      onSelect={() => {
                        if (!token) {
                          pendingSelectRef.current = { kind: 'OUTBOUND', offer };
                          setShowAuth(true);
                          setNoticeMsg(`Please sign in to continue booking ${offer.legs.map((l) => l.flightNumber).join(' / ')}.`);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                          return;
                        }
                        setSelectedFlight(offer);
                      }}
                    />
                  ))}

                  {tripType === 'ROUND_TRIP' && (
                    <>
                      <h3 style={{ fontSize: 22, marginTop: 10 }}>Step 2 — Select Return Itinerary ({destination} → {origin})</h3>
                      {returnFlights.length === 0 ? (
                        <div className="surface-card" style={{ borderColor: 'var(--danger)', background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                          No return flight currently operates on {destination} → {origin}. Switch to <strong>One Way</strong> to book only the outbound flight.
                        </div>
                      ) : (
                        returnFlights.map((offer) => (
                          <FlightOfferCard
                            key={offer.offerId}
                            offer={offer}
                            selected={selectedReturnFlight?.offerId === offer.offerId}
                            activeCabin={cabinClass}
                            onSelectCabin={setCabinClass}
                            actionLabel="Select Return"
                            onSelect={() => {
                              if (!token) {
                                pendingSelectRef.current = { kind: 'RETURN', offer };
                                setShowAuth(true);
                                setNoticeMsg(`Please sign in to continue booking ${offer.legs.map((l) => l.flightNumber).join(' / ')}.`);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                                return;
                              }
                              setSelectedReturnFlight(offer);
                            }}
                          />
                        ))
                      )}
                    </>
                  )}
                </section>
              )}

              {/* Guided 4-Step Checkout Wizard (Flights -> Passenger -> 3D Seat Selection -> Review & Pay) */}
              {selectedFlight && (tripType === 'ONE_WAY' || selectedReturnFlight) && (
                <section className="surface-card" style={{ display: 'grid', gap: 20 }}>
                  {/* Progress Bar */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, paddingBottom: 14, borderBottom: '1px solid var(--border)' }}>
                    {[
                      { key: 'FLIGHTS', label: '1. Flights', done: true, active: false },
                      { key: 'PASSENGER', label: '2. Passenger Details', done: checkoutStep !== 'PASSENGER', active: checkoutStep === 'PASSENGER' },
                      { key: 'SEAT', label: '3. 3D Seat Selection', done: checkoutStep === 'REVIEW', active: checkoutStep === 'SEAT' },
                      { key: 'REVIEW', label: '4. Review & Pay', done: false, active: checkoutStep === 'REVIEW' },
                    ].map((s) => (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => {
                          setCheckoutError('');
                          if (s.key === 'FLIGHTS') setSelectedFlight(null);
                          else if (s.key === 'PASSENGER') setCheckoutStep('PASSENGER');
                          else if (s.key === 'SEAT') {
                            if ((passengerName.trim() || userName || '').length < 2) {
                              setCheckoutError('Enter passenger full name before choosing seats.');
                              setCheckoutStep('PASSENGER');
                            } else setCheckoutStep('SEAT');
                          } else if (s.key === 'REVIEW') {
                            if ((passengerName.trim() || userName || '').length < 2) {
                              setCheckoutError('Enter passenger full name before reviewing.');
                              setCheckoutStep('PASSENGER');
                            } else setCheckoutStep('REVIEW');
                          }
                        }}
                        style={{
                          padding: '9px 10px',
                          borderRadius: 10,
                          border: s.active ? '1.5px solid var(--brand)' : '1px solid var(--border)',
                          background: s.active ? 'var(--brand)' : s.done ? 'var(--success-bg)' : 'var(--bg-subtle)',
                          color: s.active ? '#FFFFFF' : s.done ? 'var(--success)' : 'var(--ink-secondary)',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                          textAlign: 'center',
                        }}
                      >
                        {s.done ? `✓ ${s.label}` : s.label}
                      </button>
                    ))}
                  </div>

                  {checkoutError && (
                    <div role="alert" style={{ padding: '12px 14px', borderRadius: 10, border: '1px solid var(--danger)', background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13 }}>
                      {checkoutError}
                    </div>
                  )}

                  {checkoutStep === 'PASSENGER' && (
                    <div style={{ display: 'grid', gap: 18 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                        <h2 style={{ fontSize: 26 }}>Passenger Details &amp; Add-Ons · {selectedFlight.legs.map((leg) => leg.flightNumber).join(' / ')}</h2>
                        <button type="button" className="btn-outline" onClick={() => setSelectedFlight(null)}>Change Flight</button>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                        <div>
                          <label className="field-label">Full Name (as in passport) *</label>
                          <input className="input" value={passengerName} onChange={(e) => { setPassengerName(e.target.value); setCheckoutError(''); }} placeholder="Aarav Patel" required />
                        </div>
                        <div>
                          <label className="field-label">Date of Birth</label>
                          <input type="date" className="input" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
                        </div>
                        <div>
                          <label className="field-label">Meal Preference</label>
                          <select className="input" value={meal} onChange={(e) => setMeal(e.target.value)}>
                            {MEAL_OPTIONS.map((m) => <option key={m} value={m}>{m}</option>)}
                          </select>
                        </div>
                      </div>

                      {isBirthdayMatch && (
                        <div style={{ padding: 14, borderRadius: 12, background: 'var(--accent-soft)', border: '1px solid #DECBA2', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                          <Gift size={18} color="var(--accent)" />
                          <span>Happy Birthday! Your travel date matches your birthday — our cabin crew will note a celebration surprise after passport check.</span>
                        </div>
                      )}

                      <div>
                        <div className="field-label">Special Assistance (Optional)</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {ASSISTANCE_OPTIONS.map((opt) => (
                            <button key={opt} type="button" onClick={() => toggleAssistance(opt)} className={assistance.includes(opt) ? 'btn-primary' : 'btn-outline'} style={{ fontSize: 12, padding: '6px 12px' }}>
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
                        <div style={{ padding: 18, borderRadius: 14, background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
                          <h3 style={{ fontSize: 18, marginBottom: 8 }}>Airport Transfer</h3>
                          <select className="input" value={transferId} onChange={(e) => setTransferId(e.target.value)}>
                            {TRANSFER_OPTIONS.map((tr) => <option key={tr.id} value={tr.id}>{tr.label} (+₹{tr.priceINR})</option>)}
                          </select>
                          <p style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 8 }}>{transfer.note}</p>
                        </div>
                        <div style={{ padding: 18, borderRadius: 14, background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
                          <h3 style={{ fontSize: 18, marginBottom: 8 }}>Partner Hotel Comparison</h3>
                          <select className="input" value={hotelId} onChange={(e) => setHotelId(e.target.value)}>
                            {HOTEL_OPTIONS.map((h) => <option key={h.id} value={h.id}>{h.name} {h.ourPriceINR > 0 ? `(+₹${h.ourPriceINR})` : ''}</option>)}
                          </select>
                          {hotel.id !== 'NONE' && (
                            <p style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 8 }}>
                              Public rate: ₹{hotel.publicPriceINR.toLocaleString('en-IN')} · Our rate: <strong>₹{hotel.ourPriceINR.toLocaleString('en-IN')}</strong> (Save ₹{hotelSaving.toLocaleString('en-IN')}). Backup: {hotel.backupName}.
                            </p>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ padding: '12px 24px' }}
                          onClick={() => {
                            const nameToUse = passengerName.trim() || userName || '';
                            if (nameToUse.length < 2) {
                              setCheckoutError('Please enter your full name (as in passport) to continue to 3D Seat Selection.');
                              return;
                            }
                            if (!passengerName.trim() && userName) setPassengerName(userName);
                            setCheckoutError('');
                            setCheckoutStep('SEAT');
                          }}
                        >
                          Continue to 3D Seat Selection →
                        </button>
                      </div>
                    </div>
                  )}

                  {checkoutStep === 'SEAT' && (() => {
                    const combinedLegs = [
                      ...selectedFlight.legs,
                      ...(tripType === 'ROUND_TRIP' && selectedReturnFlight ? selectedReturnFlight.legs : []),
                    ];
                    return (
                      <SeatSelectionStep
                        cabinClass={cabinClass}
                        flightNumber={combinedLegs[0].flightNumber}
                        originIata={combinedLegs[0].originIata}
                        destinationIata={combinedLegs[combinedLegs.length - 1].destinationIata}
                        aircraftModel={combinedLegs[0].aircraftModel}
                        segments={combinedLegs.map((leg) => ({
                          id: leg._id,
                          flightNumber: leg.flightNumber,
                          originIata: leg.originIata,
                          destinationIata: leg.destinationIata,
                          aircraftModel: leg.aircraftModel,
                        }))}
                        segmentSeats={segmentSeats}
                        onSelectSegmentSeat={(segId, seat) =>
                          setSegmentSeats((prev) => ({ ...prev, [segId]: seat }))
                        }
                        selectedSeat={selectedSeat}
                        onSelectSeat={setSelectedSeat}
                        onOpen3DCabin={() => setShowCabinTour(true)}
                        onBack={() => setCheckoutStep('PASSENGER')}
                        onContinue={() => setCheckoutStep('REVIEW')}
                      />
                    );
                  })()}

                  {checkoutStep === 'REVIEW' && (() => {
                    const outQuote = getOfferCabinFares(selectedFlight)[cabinClass];
                    const retQuote =
                      tripType === 'ROUND_TRIP' && selectedReturnFlight
                        ? getOfferCabinFares(selectedReturnFlight)[cabinClass]
                        : null;
                    const combinedLegs = [
                      ...selectedFlight.legs,
                      ...(tripType === 'ROUND_TRIP' && selectedReturnFlight ? selectedReturnFlight.legs : []),
                    ];
                    const seatSummary = combinedLegs
                      .map((leg, i) => {
                        const s =
                          segmentSeats[leg._id] ||
                          (i === 0 ? selectedSeat : '') ||
                          (cabinClass === 'BUSINESS' ? '2K' : cabinClass === 'PREMIUM_ECONOMY' ? '11H' : '21A');
                        return `${leg.flightNumber}: ${s}`;
                      })
                      .join(' · ');
                    const grandTotalINR =
                      outQuote.totalPriceWithTaxesINR +
                      (retQuote ? retQuote.totalPriceWithTaxesINR : 0) +
                      transfer.priceINR +
                      hotel.ourPriceINR;
                    return (
                    <div style={{ padding: 20, borderRadius: 14, background: 'var(--bg-page)', border: '1px solid var(--border)', display: 'grid', gap: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        <h3 style={{ fontSize: 22, margin: 0 }}>Review &amp; Confirm Reservation</h3>
                        <button type="button" className="btn-outline" style={{ fontSize: 12 }} onClick={() => setCheckoutStep('SEAT')}>
                          ← Change Seat ({selectedSeat || (cabinClass === 'BUSINESS' ? '2K' : cabinClass === 'PREMIUM_ECONOMY' ? '11H' : '21A')})
                        </button>
                      </div>
                      <div style={{ fontSize: 14, display: 'grid', gap: 7 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Passenger</span><strong>{passengerName.trim() || userName}</strong></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span>Selected Cabin &amp; Seat(s)</span><strong style={{ textAlign: 'right' }}>{cabinClass.replace('_', ' ')} · {seatSummary}</strong></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Meal Preference</span><span>{meal}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Outbound Base ({selectedFlight.legs.map((leg) => leg.flightNumber).join(' / ')} · {cabinClass.replace('_', ' ')})</span><span>₹{outQuote.baseFareINR.toLocaleString('en-IN')}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Outbound Taxes &amp; GST ({outQuote.gstRatePct}%)</span><span>₹{outQuote.taxINR.toLocaleString('en-IN')}</span></div>
                        {retQuote && selectedReturnFlight && (
                          <>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Return Base ({selectedReturnFlight.legs.map((leg) => leg.flightNumber).join(' / ')} · {cabinClass.replace('_', ' ')})</span><span>₹{retQuote.baseFareINR.toLocaleString('en-IN')}</span></div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Return Taxes &amp; GST ({retQuote.gstRatePct}%)</span><span>₹{retQuote.taxINR.toLocaleString('en-IN')}</span></div>
                          </>
                        )}
                        {transfer.priceINR > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{transfer.label}</span><span>₹{transfer.priceINR.toLocaleString('en-IN')}</span></div>}
                        {hotel.ourPriceINR > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{hotel.name}</span><span>₹{hotel.ourPriceINR.toLocaleString('en-IN')}</span></div>}
                        <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 6, fontSize: 20, fontWeight: 700, color: 'var(--brand)' }}>
                          <span>Total Payable ({tripType === 'ROUND_TRIP' ? 'Round Trip' : 'One Way'})</span>
                          <span>₹{grandTotalINR.toLocaleString('en-IN')}</span>
                        </div>
                      </div>
                      <button type="button" className="btn-primary" style={{ width: '100%', padding: '13px 18px', fontSize: 15 }} disabled={busy} onClick={() => void confirmReservation()}>
                        {busy ? 'Reserving Seat...' : token ? 'Reserve Seat & Proceed to Payment' : 'Sign In & Reserve Seat'}
                      </button>
                    </div>
                    );
                  })()}
                </section>
              )}
            </div>
          )}

          {page === 'trips' && (
            <TripsAndCheckInPage
              trips={trips}
              checkedInPnrs={checkedInPnrs}
              busy={busy}
              onPayTrip={payTrip}
              onCancelTrip={cancelTrip}
              onCheckIn={(pnr) => setCheckedInPnrs((prev) => (prev.includes(pnr) ? prev : [...prev, pnr]))}
              onUpdateTripSeats={(pnr, primarySeat, segMap) => {
                setTrips((prev) =>
                  prev.map((tr) =>
                    tr.pnr === pnr ? { ...tr, seatNumber: primarySeat, segmentSeats: segMap } : tr
                  )
                );
                setNoticeMsg(`Updated seat selection for reference ${pnr} (Seat ${primarySeat}).`);
              }}
              onOpen3DCabin={() => setShowCabinTour(true)}
            />
          )}
          {page === 'corporate' && <CorporatePage />}
          {page === 'loyalty' && <LoyaltyPage flownTripsCount={trips.filter((tr) => tr.ticketStatus === 'ISSUED' || tr.ticketStatus === 'FLOWN').length} />}
          {page === 'offers' && <OffersAndLayoverPage />}
          {page === 'help' && (
            <HelpAndLegalPage
              token={token}
              consentMarketing={consentMarketing}
              onToggleConsent={setConsentMarketing}
              onRequireSignIn={() => setShowAuth(true)}
            />
          )}
          {page === 'profile' && (
            <ProfilePage
              token={token}
              userName={userName}
              userEmail={userEmail}
              consentMarketing={consentMarketing}
              onToggleConsent={setConsentMarketing}
              onRequireSignIn={() => setShowAuth(true)}
              onLogoutAll={logoutAllDevices}
              onSignOut={signOut}
            />
          )}
            </motion.div>
          </AnimatePresence>
        </main>
      )}

      <footer style={{ background: '#1A161F', color: '#D8D2C8', padding: '26px 24px', marginTop: 'auto', fontSize: 12 }}>
        <div style={{ maxWidth: 1240, margin: '0 auto', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <span>© Bharat Airlines · Transparent fares include applicable taxes before payment.</span>
          <span>Conditions of Carriage · Privacy Policy · Refund Rights · Accessibility</span>
        </div>
      </footer>
    </div>
  );
}
