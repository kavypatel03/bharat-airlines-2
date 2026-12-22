import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const HUBS: Array<{ iata: string; city: string; lat: number; lon: number; isHub?: boolean }> = [
  { iata: 'DEL', city: 'New Delhi (Hub)', lat: 28.56, lon: 77.1, isHub: true },
  { iata: 'BOM', city: 'Mumbai (Hub)', lat: 19.09, lon: 72.87, isHub: true },
  { iata: 'BLR', city: 'Bengaluru (Hub)', lat: 13.2, lon: 77.71, isHub: true },
  { iata: 'DXB', city: 'Dubai', lat: 25.25, lon: 55.36 },
  { iata: 'SIN', city: 'Singapore', lat: 1.36, lon: 103.99 },
  { iata: 'LHR', city: 'London Heathrow', lat: 51.47, lon: -0.45 },
  { iata: 'FRA', city: 'Frankfurt', lat: 50.04, lon: 8.56 },
  { iata: 'SYD', city: 'Sydney', lat: -33.94, lon: 151.18 },
];

const ROUTES: Array<[string, string]> = [
  ['DEL', 'DXB'],
  ['DEL', 'LHR'],
  ['DEL', 'FRA'],
  ['BOM', 'DXB'],
  ['BOM', 'SIN'],
  ['BLR', 'SIN'],
  ['DEL', 'SIN'],
  ['SIN', 'SYD'],
];

export function RouteNetworkMap() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = L.map(containerRef.current, { center: [22, 68], zoom: 3, scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const byIata = new Map(HUBS.map((h) => [h.iata, h]));
    for (const [a, b] of ROUTES) {
      const p1 = byIata.get(a)!;
      const p2 = byIata.get(b)!;
      L.polyline(
        [
          [p1.lat, p1.lon],
          [p2.lat, p2.lon],
        ],
        { color: '#C9A24B', weight: 2.2, opacity: 0.85, dashArray: a === 'SIN' ? '5,5' : undefined }
      ).addTo(map);
    }

    for (const h of HUBS) {
      L.circleMarker([h.lat, h.lon], {
        radius: h.isHub ? 8 : 5,
        fillColor: h.isHub ? '#C9A24B' : '#47143D',
        color: '#FFFDF8',
        weight: 2,
        fillOpacity: 1,
      })
        .bindPopup(`<strong>${h.iata}</strong> — ${h.city}`)
        .addTo(map);
    }

    return () => {
      map.remove();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{ width: '100%', height: 340, borderRadius: 14, overflow: 'hidden', border: '1px solid var(--border)' }}
      aria-label="Bharat Airlines network route map"
    />
  );
}
