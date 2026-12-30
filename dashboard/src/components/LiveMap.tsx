import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface LiveFlightItem {
  flightNumber: string;
  aircraftRegistration: string;
  aircraftModel: string;
  originIata: string;
  destinationIata: string;
  originCoord: [number, number];
  destCoord: [number, number];
  status: string;
  lat: number;
  lon: number;
  headingDeg: number;
  altitudeFt: number;
  groundSpeedKt: number;
  progressPct: number;
  etd: string;
  eta: string;
  minutesToLanding: number;
  isAirborne: boolean;
  delayMinutes?: number;
  delayReason?: string;
}

const HUB_AIRPORTS: Array<{ iata: string; city: string; lat: number; lon: number; isHub?: boolean }> = [
  { iata: 'DEL', city: 'New Delhi (Primary Hub)', lat: 28.5562, lon: 77.1, isHub: true },
  { iata: 'BOM', city: 'Mumbai (Primary Hub)', lat: 19.0896, lon: 72.8656, isHub: true },
  { iata: 'BLR', city: 'Bengaluru (Hub)', lat: 13.1986, lon: 77.7066, isHub: true },
  { iata: 'HYD', city: 'Hyderabad', lat: 17.2403, lon: 78.4294 },
  { iata: 'MAA', city: 'Chennai', lat: 12.9941, lon: 80.1709 },
  { iata: 'DXB', city: 'Dubai', lat: 25.2532, lon: 55.3657 },
  { iata: 'SIN', city: 'Singapore', lat: 1.3644, lon: 103.9915 },
  { iata: 'LHR', city: 'London Heathrow', lat: 51.47, lon: -0.4543 },
  { iata: 'CDG', city: 'Paris CDG', lat: 49.0097, lon: 2.5479 },
  { iata: 'FRA', city: 'Frankfurt', lat: 50.0379, lon: 8.5622 },
  { iata: 'SYD', city: 'Sydney', lat: -33.9399, lon: 151.1753 },
];

export function LiveMap({
  onRefresh,
}: {
  onRefresh: () => Promise<LiveFlightItem[]>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const [selected, setSelected] = useState<LiveFlightItem | null>(null);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { center: [22, 68], zoom: 3, scrollWheelZoom: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    mapRef.current = map;

    // Always render permanent Hub & Destination Airport markers
    const hubLayer = L.layerGroup().addTo(map);
    for (const h of HUB_AIRPORTS) {
      L.circleMarker([h.lat, h.lon], {
        radius: h.isHub ? 8 : 5,
        fillColor: h.isHub ? '#C8A96A' : '#2BB3A3',
        color: '#05090E',
        weight: 2,
        fillOpacity: 1,
      })
        .bindTooltip(`<strong>${h.iata}</strong> — ${h.city}`, { permanent: Boolean(h.isHub), direction: 'top', offset: [0, -6] })
        .bindPopup(`<strong>${h.iata}</strong><br/>${h.city}`)
        .addTo(hubLayer);
    }

    layerRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const render = async () => {
      const flights = await onRefresh().catch(() => []);
      if (!active || !layerRef.current) return;
      setCount(flights.length);
      layerRef.current.clearLayers();

      for (const fl of flights) {
        L.polyline([fl.originCoord, fl.destCoord], {
          color: fl.isAirborne ? '#22C55E' : '#2BB3A3',
          weight: fl.isAirborne ? 2.4 : 1.4,
          dashArray: fl.isAirborne ? undefined : '5,6',
          opacity: 0.78,
        }).addTo(layerRef.current);

        const icon = L.divIcon({
          className: 'ba-plane-icon',
          html: `<div style="transform: rotate(${fl.headingDeg - 90}deg); font-size: ${fl.isAirborne ? 22 : 16}px; color: ${fl.isAirborne ? '#22C55E' : '#C8A96A'}; text-shadow: 0 1px 6px rgba(0,0,0,0.9);">✈</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });

        L.marker([fl.lat, fl.lon], { icon })
          .on('click', () => setSelected(fl))
          .bindTooltip(`${fl.flightNumber} · ${fl.originIata}→${fl.destinationIata} (${fl.status}) · ETD ${new Date(fl.etd).toISOString().slice(11, 16)}Z`)
          .addTo(layerRef.current);
      }
    };

    void render();
    const id = setInterval(() => void render(), 10_000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [onRefresh]);

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
        <span>Tracking <strong>{count}</strong> active/scheduled flight(s) · <strong>{HUB_AIRPORTS.filter((h) => h.isHub).length}</strong> hubs &amp; <strong>{HUB_AIRPORTS.length}</strong> airports shown</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span>● <span style={{ color: '#C8A96A' }}>Gold</span> = Primary Hub</span>
          <span>● <span style={{ color: '#2BB3A3' }}>Teal</span> = Destination</span>
          <span>Refreshes every 10s</span>
        </span>
      </div>
      <div
        ref={containerRef}
        style={{ width: '100%', height: 440, borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)' }}
        aria-label="Live fleet tracking map"
      />
      {selected && (
        <div style={{ padding: 14, borderRadius: 10, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <strong>{selected.flightNumber} · {selected.originIata} → {selected.destinationIata} ({selected.aircraftRegistration} · {selected.aircraftModel})</strong>
            <span className="badge" style={{ color: selected.isAirborne ? 'var(--success)' : 'var(--primary)' }}>{selected.status}</span>
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', color: 'var(--text-muted)' }}>
            <span>ETD: <strong>{new Date(selected.etd).toISOString().slice(0, 16).replace('T', ' ')}Z</strong></span>
            <span>ETA: <strong>{new Date(selected.eta).toISOString().slice(0, 16).replace('T', ' ')}Z</strong></span>
            <span>Alt: <strong>{selected.altitudeFt.toLocaleString()} ft</strong></span>
            <span>Speed: <strong>{selected.groundSpeedKt} kt</strong></span>
            <span>Progress: <strong>{selected.progressPct}%</strong></span>
            {selected.minutesToLanding > 0 && <span>Landing in: <strong>{selected.minutesToLanding} min</strong></span>}
            {(selected.delayMinutes ?? 0) > 0 && (
              <span style={{ color: 'var(--warning)' }}>Delay: +{selected.delayMinutes}m ({selected.delayReason})</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
