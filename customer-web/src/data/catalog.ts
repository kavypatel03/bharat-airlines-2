export type Lang = 'en' | 'hi' | 'gu';
export type FareClass = 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS';
export type PageKey = 'home' | 'flights' | 'trips' | 'corporate' | 'loyalty' | 'offers' | 'help' | 'profile';

export const AIRPORT_TZ: Record<string, string> = {
  DEL: 'Asia/Kolkata',
  BOM: 'Asia/Kolkata',
  BLR: 'Asia/Kolkata',
  HYD: 'Asia/Kolkata',
  AMD: 'Asia/Kolkata',
  MAA: 'Asia/Kolkata',
  CCU: 'Asia/Kolkata',
  COK: 'Asia/Kolkata',
  GOI: 'Asia/Kolkata',
  DXB: 'Asia/Dubai',
  SIN: 'Asia/Singapore',
  LHR: 'Europe/London',
  CDG: 'Europe/Paris',
  FRA: 'Europe/Berlin',
  SYD: 'Australia/Sydney',
};

export function formatAirportTime(iso: string, iata: string): string {
  const tz = AIRPORT_TZ[iata] || 'UTC';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

export function formatAirportDay(iso: string, iata: string): string {
  const tz = AIRPORT_TZ[iata] || 'UTC';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    day: '2-digit',
    month: 'short',
  }).format(new Date(iso));
}

export function formatAirportIsoDate(iso: string, iata: string): string {
  const tz = AIRPORT_TZ[iata] || 'UTC';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export const AIRPORTS = [
  { iata: 'DEL', city: 'New Delhi', name: 'Indira Gandhi International Airport' },
  { iata: 'BOM', city: 'Mumbai', name: 'Chhatrapati Shivaji Maharaj International Airport' },
  { iata: 'BLR', city: 'Bengaluru', name: 'Kempegowda International' },
  { iata: 'HYD', city: 'Hyderabad', name: 'Rajiv Gandhi International' },
  { iata: 'AMD', city: 'Ahmedabad', name: 'Sardar Vallabhbhai Patel International' },
  { iata: 'MAA', city: 'Chennai', name: 'Chennai International Airport' },
  { iata: 'CCU', city: 'Kolkata', name: 'Netaji Subhas Chandra Bose International' },
  { iata: 'COK', city: 'Kochi', name: 'Cochin International Airport' },
  { iata: 'GOI', city: 'Goa', name: 'Manohar / Dabolim Airport' },
  { iata: 'DXB', city: 'Dubai', name: 'Dubai International' },
  { iata: 'SIN', city: 'Singapore', name: 'Changi Airport' },
  { iata: 'LHR', city: 'London', name: 'Heathrow Airport' },
  { iata: 'CDG', city: 'Paris', name: 'Charles de Gaulle Airport' },
  { iata: 'FRA', city: 'Frankfurt', name: 'Frankfurt Airport' },
  { iata: 'SYD', city: 'Sydney', name: 'Kingsford Smith' },
] as const;

export const FARE_FAMILIES: Array<{
  key: FareClass;
  name: string;
  multiplier: number;
  gstRatePct: number;
  baggage: string;
  seat: string;
  changes: string;
  refunds: string;
  lounge: string;
  meal: string;
  milesRate: string;
}> = [
  {
    key: 'ECONOMY',
    name: 'Economy Classic',
    multiplier: 1,
    gstRatePct: 5,
    baggage: '25 kg check-in + 7 kg cabin',
    seat: 'Standard seat selection',
    changes: 'Date change with fare difference',
    refunds: 'Refundable minus standard fare fee',
    lounge: 'Optional lounge pass on long layovers',
    meal: 'Warm regional meal included',
    milesRate: '1 mile per 2 km flown',
  },
  {
    key: 'PREMIUM_ECONOMY',
    name: 'Premium Economy',
    multiplier: 1.95,
    gstRatePct: 12,
    baggage: '30 kg check-in + 8 kg cabin',
    seat: '38-inch pitch, leg rest, priority boarding',
    changes: 'Reduced date change fee',
    refunds: 'High refund flexibility',
    lounge: 'Preferential hub lounge rate',
    meal: 'Three-course plated regional dining',
    milesRate: '1 mile per km flown',
  },
  {
    key: 'BUSINESS',
    name: 'Business Suite',
    multiplier: 3.4,
    gstRatePct: 12,
    baggage: '40 kg check-in + 12 kg cabin',
    seat: '1-2-1 lie-flat direct aisle access',
    changes: 'Flexible change without penalty',
    refunds: 'Full fare refund flexibility',
    lounge: 'Complimentary hub lounge & rest rooms',
    meal: 'Dine-on-demand chef-curated royal menu',
    milesRate: '2 miles per km flown',
  },
];

export const TRANSFER_OPTIONS = [
  { id: 'NONE', label: 'No ground transfer', priceINR: 0, note: 'Proceed directly to the airport.' },
  { id: 'SHARED_BUS', label: 'Shared Intercity AC Coach', priceINR: 650, note: 'Departs when 10–15 guests book from the same city; price drops as seats fill.' },
  { id: 'PRIVATE_TAXI', label: 'Private Airport Taxi (Return)', priceINR: 2400, note: 'Doorstep pickup and drop-off on landing with live driver details.' },
] as const;

export const HOTEL_OPTIONS = [
  {
    id: 'NONE',
    name: 'No hotel needed',
    city: 'Any',
    stars: 0,
    rating: 0,
    publicPriceINR: 0,
    ourPriceINR: 0,
    releaseRule: '',
    available: true,
    backupName: '',
  },
  {
    id: 'HTL-DXB-1',
    name: 'Al Barsha Crown Suites',
    city: 'DXB',
    stars: 4,
    rating: 4.5,
    publicPriceINR: 6800,
    ourPriceINR: 5400,
    releaseRule: 'Free cancellation up to 72 hours before check-in',
    available: true,
    backupName: 'Deira Bay Residency (equivalent 4-star backup)',
  },
  {
    id: 'HTL-SIN-1',
    name: 'Marina Horizon Inn',
    city: 'SIN',
    stars: 4,
    rating: 4.6,
    publicPriceINR: 11200,
    ourPriceINR: 9400,
    releaseRule: 'Free cancellation up to 72 hours before check-in',
    available: true,
    backupName: 'Bugis Orchid Hotel (equivalent 4-star backup)',
  },
] as const;

export const MEAL_OPTIONS = [
  'Regional Indian Vegetarian',
  'Jain Vegetarian',
  'Vegan Wellness',
  'Diabetic Friendly',
  'Child Meal',
  'Classic Non-Vegetarian',
] as const;

export const ASSISTANCE_OPTIONS = [
  'Wheelchair — Ramp / Gate',
  'Wheelchair — Cabin Seat',
  'Visual Support',
  'Hearing Support',
  'Medical Oxygen Request',
  'Unaccompanied Minor',
] as const;

export const LAYOVER_TIERS = [
  { duration: 'Under 4 Hours', title: 'Express Snack & Refresh Lounge', details: 'Quiet seating, warm beverages, regional snacks, charging points, and fast gate transfer.' },
  { duration: '4 to 8 Hours', title: 'Comfort Transit Lounge', details: 'Full dining buffet, shower suites, high-speed Wi-Fi, and family quiet zone.' },
  { duration: 'Over 8 Hours', title: 'Rest Suite & Optional City Tour', details: 'Private rest room access plus optional guided city tour when passport and visa rules permit exit.' },
] as const;

export const LOYALTY_TIERS = [
  { name: 'Ivory Member', threshold: '0 miles (on signup)', benefits: 'Earn miles on every flown sector, priority web check-in alerts, saved travellers.' },
  { name: 'Gold Lotus', threshold: '25,000 flown miles / year', benefits: 'Extra 10 kg baggage, complimentary preferred seat selection, priority boarding.' },
  { name: 'Royal Plum', threshold: '60,000 flown miles / year', benefits: 'Complimentary hub lounge access, extra 20 kg baggage, dedicated support desk.' },
] as const;

export const FAQS = [
  { q: 'Are taxes and fees included in the displayed fare?', a: 'Yes. Every flight card and checkout screen shows the exact base fare, GST/taxes, and total payable amount before payment.' },
  { q: 'When are Bharat Miles awarded?', a: 'Miles are awarded strictly for eligible paid and flown segments. Cancelled or refunded tickets do not earn miles.' },
  { q: 'What happens if my preferred hotel is full?', a: 'Before payment, we clearly disclose an equivalent backup hotel in the same city with its release and cancellation rules.' },
  { q: 'Who verifies passport and visa entry rules?', a: 'We display guidance where available, and passengers remain responsible for verifying official entry and transit rules.' },
  { q: 'How do I request wheelchair or medical assistance?', a: 'Select special assistance during passenger details entry or through Manage Booking at least 48 hours before departure.' },
] as const;

export const COPY: Record<
  Lang,
  {
    tagline: string;
    heroTitle: string;
    heroSubtitle: string;
    searchBtn: string;
    liteMode: string;
    noFlights: string;
  }
> = {
  en: {
    tagline: 'Connecting India to the World with Grace & Precision',
    heroTitle: 'Royal Indian Hospitality in the Sky',
    heroSubtitle: 'Transparent tax-included fares, interactive aircraft exploration, and seamless door-to-door journeys.',
    searchBtn: 'Search Flights',
    liteMode: 'Lite Mode',
    noFlights: 'No flights are available for that search.',
  },
  hi: {
    tagline: 'भारत को दुनिया से शालीनता और सटीकता के साथ जोड़ते हुए',
    heroTitle: 'आसमान में शाही भारतीय आतिथ्य',
    heroSubtitle: 'पारदर्शी कर-सहित किराए, इंटरैक्टिव विमान दर्शन और सरल डोर-टू-डोर यात्राएँ।',
    searchBtn: 'उड़ान खोजें',
    liteMode: 'लाइट मोड',
    noFlights: 'इस खोज के लिए कोई उड़ान उपलब्ध नहीं है।',
  },
  gu: {
    tagline: 'ભારતને વિશ્વ સાથે ગૌરવ અને ચોકસાઈથી જોડતું',
    heroTitle: 'આકાશમાં શાહી ભારતીય આતિથ્ય',
    heroSubtitle: 'પારદર્શક કર-સહિત ભાડા, ઇન્ટરેક્ટિવ વિમાન દર્શન અને સરળ ડોર-ટુ-ડોર પ્રવાસ.',
    searchBtn: 'ફ્લાઇટ શોધો',
    liteMode: 'લાઇટ મોડ',
    noFlights: 'આ શોધ માટે કોઈ ફ્લાઇટ ઉપલબ્ધ નથી.',
  },
};
