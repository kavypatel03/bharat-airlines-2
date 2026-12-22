import { useState } from 'react';
import { Luggage, Award, Radio, CheckCircle2, AlertCircle } from 'lucide-react';
import type { FareClass } from '../data/catalog';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:4000/api/v1';

const ROUTE_DISTANCES_KM: Record<string, number> = {
  'DEL-DXB': 2195,
  'BOM-DXB': 1930,
  'DEL-SIN': 4150,
  'BOM-SIN': 3920,
  'BLR-SIN': 3175,
  'DEL-LHR': 6720,
  'DEL-FRA': 6130,
  'SIN-SYD': 6300,
};

const BASE_ALLOWANCE_KG: Record<FareClass, { checked: number; cabin: number }> = {
  ECONOMY: { checked: 25, cabin: 7 },
  PREMIUM_ECONOMY: { checked: 30, cabin: 8 },
  BUSINESS: { checked: 40, cabin: 12 },
};

const TIER_BONUS_KG: Record<string, number> = {
  IVORY: 0,
  GOLD_LOTUS: 10,
  ROYAL_PLUM: 20,
};

const TIER_MILES_MULT: Record<string, number> = {
  IVORY: 1,
  GOLD_LOTUS: 1.25,
  ROYAL_PLUM: 1.5,
};

const CABIN_MILES_RATE: Record<FareClass, number> = {
  ECONOMY: 0.5,
  PREMIUM_ECONOMY: 1.0,
  BUSINESS: 2.0,
};

interface StatusFlight {
  _id: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  departureUtc: string;
  arrivalUtc: string;
  aircraftModel: string;
  status: string;
  seatsAvailable: number;
}

export function CustomerToolsSection() {
  const [tool, setTool] = useState<'BAGGAGE' | 'MILES' | 'STATUS'>('BAGGAGE');

  // Baggage state
  const [bagCabin, setBagCabin] = useState<FareClass>('ECONOMY');
  const [bagTier, setBagTier] = useState('IVORY');
  const [extraKg, setExtraKg] = useState(0);

  // Miles state
  const [milesRoute, setMilesRoute] = useState('DEL-DXB');
  const [milesCabin, setMilesCabin] = useState<FareClass>('ECONOMY');
  const [milesTier, setMilesTier] = useState('IVORY');

  // Live Flight Status state
  const [flightQuery, setFlightQuery] = useState('BH402');
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusResult, setStatusResult] = useState<StatusFlight[] | null>(null);
  const [statusError, setStatusError] = useState('');

  const allowance = BASE_ALLOWANCE_KG[bagCabin];
  const totalCheckedKg = allowance.checked + TIER_BONUS_KG[bagTier] + extraKg;
  const airportRateINR = extraKg * 850;
  const onlineRateINR = Math.round(airportRateINR * 0.72); // 28% online pre-purchase saving
  const bagSavingINR = airportRateINR - onlineRateINR;

  const distanceKm = ROUTE_DISTANCES_KM[milesRoute] ?? 2200;
  const estimatedMiles = Math.round(distanceKm * CABIN_MILES_RATE[milesCabin] * TIER_MILES_MULT[milesTier]);

  async function checkLiveStatus(e: React.FormEvent) {
    e.preventDefault();
    setStatusLoading(true);
    setStatusError('');
    setStatusResult(null);
    try {
      const res = await fetch(`${API_BASE}/public/flights/search`);
      if (!res.ok) throw new Error('Unable to connect to live operations schedule.');
      const json = await res.json();
      const all: StatusFlight[] = Array.isArray(json?.data?.flights) ? json.data.flights : [];
      const q = flightQuery.trim().toUpperCase();
      setStatusResult(
        q
          ? all.filter(
              (f) =>
                f.flightNumber.toUpperCase().includes(q) ||
                `${f.originIata}-${f.destinationIata}`.includes(q)
            )
          : all
      );
    } catch (err) {
      setStatusError((err as Error).message);
    } finally {
      setStatusLoading(false);
    }
  }

  return (
    <section className="surface-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginBottom: 18 }}>
        <div>
          <div className="pill pill-accent" style={{ marginBottom: 8 }}>Self-Service Tools</div>
          <h2 style={{ fontSize: 30 }}>Plan Baggage, Miles &amp; Live Status</h2>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setTool('BAGGAGE')} className={tool === 'BAGGAGE' ? 'btn-primary' : 'btn-outline'} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <Luggage size={14} /> Baggage Calculator
          </button>
          <button type="button" onClick={() => setTool('MILES')} className={tool === 'MILES' ? 'btn-primary' : 'btn-outline'} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <Award size={14} /> Miles Calculator
          </button>
          <button type="button" onClick={() => setTool('STATUS')} className={tool === 'STATUS' ? 'btn-primary' : 'btn-outline'} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <Radio size={14} /> Flight Status
          </button>
        </div>
      </div>

      {tool === 'BAGGAGE' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, alignItems: 'end' }}>
          <div>
            <label className="field-label">Cabin Class</label>
            <select className="input" value={bagCabin} onChange={(e) => setBagCabin(e.target.value as FareClass)}>
              <option value="ECONOMY">Economy Classic</option>
              <option value="PREMIUM_ECONOMY">Premium Economy</option>
              <option value="BUSINESS">Business Suite</option>
            </select>
          </div>
          <div>
            <label className="field-label">Loyalty Tier</label>
            <select className="input" value={bagTier} onChange={(e) => setBagTier(e.target.value)}>
              <option value="IVORY">Ivory Member (+0 kg)</option>
              <option value="GOLD_LOTUS">Gold Lotus (+10 kg)</option>
              <option value="ROYAL_PLUM">Royal Plum (+20 kg)</option>
            </select>
          </div>
          <div>
            <label className="field-label">Add Extra Baggage (kg)</label>
            <select className="input" value={extraKg} onChange={(e) => setExtraKg(Number(e.target.value))}>
              {[0, 5, 10, 15, 20].map((kg) => (
                <option key={kg} value={kg}>{kg === 0 ? 'None' : `+${kg} kg`}</option>
              ))}
            </select>
          </div>
          <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>Total Allowance</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--brand)' }}>{totalCheckedKg} kg checked</div>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>+ {allowance.cabin} kg cabin bag</div>
            {extraKg > 0 && (
              <div style={{ fontSize: 11, color: 'var(--success)', fontWeight: 700, marginTop: 4 }}>
                Online: ₹{onlineRateINR.toLocaleString('en-IN')} (Airport: ₹{airportRateINR.toLocaleString('en-IN')} · Save ₹{bagSavingINR.toLocaleString('en-IN')})
              </div>
            )}
          </div>
        </div>
      )}

      {tool === 'MILES' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, alignItems: 'end' }}>
          <div>
            <label className="field-label">Route</label>
            <select className="input" value={milesRoute} onChange={(e) => setMilesRoute(e.target.value)}>
              {Object.entries(ROUTE_DISTANCES_KM).map(([code, km]) => (
                <option key={code} value={code}>{code} ({km.toLocaleString('en-IN')} km)</option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">Cabin Class</label>
            <select className="input" value={milesCabin} onChange={(e) => setMilesCabin(e.target.value as FareClass)}>
              <option value="ECONOMY">Economy Classic (0.5x)</option>
              <option value="PREMIUM_ECONOMY">Premium Economy (1.0x)</option>
              <option value="BUSINESS">Business Suite (2.0x)</option>
            </select>
          </div>
          <div>
            <label className="field-label">Loyalty Tier</label>
            <select className="input" value={milesTier} onChange={(e) => setMilesTier(e.target.value)}>
              <option value="IVORY">Ivory Member (1.0x)</option>
              <option value="GOLD_LOTUS">Gold Lotus (1.25x)</option>
              <option value="ROYAL_PLUM">Royal Plum (1.5x)</option>
            </select>
          </div>
          <div style={{ padding: 14, borderRadius: 12, background: 'var(--accent-soft)', border: '1px solid #DECBA2' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#6B521F', textTransform: 'uppercase' }}>Estimated One-Way Miles</div>
            <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--brand)' }}>{estimatedMiles.toLocaleString('en-IN')} miles</div>
            <div style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>Awarded strictly after flown segment.</div>
          </div>
        </div>
      )}

      {tool === 'STATUS' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <form onSubmit={checkLiveStatus} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ maxWidth: 320 }}
              placeholder="Flight number or route (e.g. BH402 or DEL-DXB)"
              value={flightQuery}
              onChange={(e) => setFlightQuery(e.target.value)}
            />
            <button type="submit" className="btn-primary" disabled={statusLoading}>
              {statusLoading ? 'Checking...' : 'Check Live Status'}
            </button>
          </form>

          {statusError && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--danger)', fontSize: 13 }}>
              <AlertCircle size={15} /> {statusError}
            </div>
          )}

          {statusResult && statusResult.length === 0 && (
            <p style={{ fontSize: 13, color: 'var(--ink-secondary)', margin: 0 }}>
              No matching scheduled flight found in the live operations database.
            </p>
          )}

          {statusResult && statusResult.length > 0 && (
            <div style={{ display: 'grid', gap: 10 }}>
              {statusResult.map((f) => (
                <div key={f._id} style={{ padding: 14, borderRadius: 12, background: 'var(--bg-subtle)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                  <div>
                    <strong>{f.flightNumber}</strong> · {f.originIata} → {f.destinationIata} ({f.aircraftModel})
                    <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      Departs {new Date(f.departureUtc).toUTCString()} · {f.seatsAvailable} seats available
                    </div>
                  </div>
                  <span className="pill pill-success">
                    <CheckCircle2 size={12} /> {f.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
