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
          color: fl.isAirborne ? '#2BB3A3' : '#64748B',
          weight: fl.isAirborne ? 2 : 1.2,
          dashArray: fl.isAirborne ? undefined : '4,5',
          opacity: 0.7,
        }).addTo(layerRef.current);

        const icon = L.divIcon({
          className: 'ba-plane-icon',
          html: `<div style="transform: rotate(${fl.headingDeg - 90}deg); font-size: ${fl.isAirborne ? 20 : 14}px; color: ${fl.isAirborne ? '#2BB3A3' : '#C9A24B'}; text-shadow: 0 1px 4px rgba(0,0,0,0.8);">✈</div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });

        L.marker([fl.lat, fl.lon], { icon })
          .on('click', () => setSelected(fl))
          .bindTooltip(`${fl.flightNumber} · ${fl.originIata}→${fl.destinationIata} (${fl.status})`)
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
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
        <span>Tracking {count} active flight(s) · refreshes every 10 seconds</span>
        <span>Click any aircraft icon for details</span>
      </div>
      <div
        ref={containerRef}
        style={{ width: '100%', height: 420, borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)' }}
        aria-label="Live fleet tracking map"
      />
      {selected && (
        <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <strong>{selected.flightNumber} · {selected.originIata} → {selected.destinationIata} ({selected.aircraftRegistration})</strong>
            <span className="mono">{selected.status}</span>
          </div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', color: 'var(--text-muted)' }}>
            <span>Alt: <strong>{selected.altitudeFt.toLocaleString()} ft</strong></span>
            <span>Speed: <strong>{selected.groundSpeedKt} kt</strong></span>
            <span>Progress: <strong>{selected.progressPct}%</strong></span>
            <span>ETA: <strong>{new Date(selected.eta).toLocaleTimeString()}</strong></span>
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
