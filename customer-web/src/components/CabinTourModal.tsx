import { useState } from 'react';
import { X, Tv, PlugZap, Armchair, UtensilsCrossed } from 'lucide-react';

type CabinClass = 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS';

const CABIN_DATA: Record<
  CabinClass,
  {
    title: string;
    image: string;
    layout: string;
    pitch: string;
    width: string;
    recline: string;
    power: string;
    ife: string;
    meal: string;
    material: string;
  }
> = {
  ECONOMY: {
    title: 'Economy Cabin',
    image: '/cabins/a350_cabin.jpg',
    layout: '3-3-3 widebody / 3-3 narrowbody',
    pitch: '31–32 inches',
    width: '18 inches',
    recline: '5 inches',
    power: 'USB-C & shared AC outlet',
    ife: '11.6-inch HD touchscreen with Indian & global cinema',
    meal: 'Warm regional vegetarian, Jain & classic choices',
    material: 'Breathable woven ivory & plum fabric',
  },
  PREMIUM_ECONOMY: {
    title: 'Premium Economy',
    image: '/cabins/a321_cabin.jpg',
    layout: '2-4-2 widebody',
    pitch: '38 inches',
    width: '19.5 inches',
    recline: '7 inches with leg rest',
    power: 'Dedicated AC + USB-C fast charge',
    ife: '13.3-inch 4K screen with noise-reducing headset',
    meal: 'Three-course regional plated meal & welcome drink',
    material: 'Soft quilted charcoal & gold-stitched leatherette',
  },
  BUSINESS: {
    title: 'Business Suite',
    image: '/cabins/a350_business.jpg',
    layout: '1-2-1 direct aisle access',
    pitch: '78-inch lie-flat bed',
    width: '21.5 inches',
    recline: '180° fully flat',
    power: 'AC, USB-C & wireless charging pad',
    ife: '18-inch 4K cinema display with live flight map',
    meal: 'Dine-on-demand chef-curated Indian royal menu',
    material: 'Supple ivory leather with warm gold trim',
  },
};

export function CabinTourModal({ onClose }: { onClose: () => void }) {
  const [cls, setCls] = useState<CabinClass>('BUSINESS');
  const [hotspot, setHotspot] = useState<'SEAT' | 'IFE' | 'POWER' | 'MEAL'>('SEAT');
  const info = CABIN_DATA[cls];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Aircraft cabin tour"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(20,4,17,0.78)',
        zIndex: 100,
        display: 'grid',
        placeItems: 'center',
        padding: 16,
      }}
    >
      <div className="card" style={{ width: '100%', maxWidth: 880, maxHeight: '92vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h2 style={{ fontSize: 28 }}>Tour Our Aircraft</h2>
            <p style={{ margin: 0, fontSize: 12, color: '#5C2F53' }}>
              Explore real cabin interiors and seat specifications across every class.
            </p>
          </div>
          <button onClick={onClose} className="btn-outline" aria-label="Close cabin tour">
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
          {(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS'] as CabinClass[]).map((k) => (
            <button
              key={k}
              onClick={() => setCls(k)}
              className={cls === k ? 'btn-primary' : 'btn-outline'}
              style={{ fontSize: 12 }}
            >
              {CABIN_DATA[k].title}
            </button>
          ))}
        </div>

        <div style={{ position: 'relative', borderRadius: 14, overflow: 'hidden', border: '1px solid #C9A24B' }}>
          <img
            src={info.image}
            alt={`${info.title} interior view`}
            style={{ width: '100%', height: 320, objectFit: 'cover', display: 'block' }}
          />
          <div style={{ position: 'absolute', bottom: 12, left: 12, right: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={() => setHotspot('SEAT')} className="btn-primary" style={{ fontSize: 12, padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Armchair size={14} /> Seat Spec
            </button>
            <button onClick={() => setHotspot('IFE')} className="btn-primary" style={{ fontSize: 12, padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Tv size={14} /> Infotainment
            </button>
            <button onClick={() => setHotspot('POWER')} className="btn-primary" style={{ fontSize: 12, padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <PlugZap size={14} /> Power
            </button>
            <button onClick={() => setHotspot('MEAL')} className="btn-primary" style={{ fontSize: 12, padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <UtensilsCrossed size={14} /> Dining
            </button>
          </div>
        </div>

        <div style={{ marginTop: 14, padding: 14, borderRadius: 12, background: '#F1E9D7', border: '1px solid #E3D6BA' }}>
          {hotspot === 'SEAT' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, fontSize: 13 }}>
              <div><strong>Layout</strong><br />{info.layout}</div>
              <div><strong>Legroom / Pitch</strong><br />{info.pitch}</div>
              <div><strong>Seat Width</strong><br />{info.width}</div>
              <div><strong>Recline</strong><br />{info.recline}</div>
              <div><strong>Material</strong><br />{info.material}</div>
            </div>
          )}
          {hotspot === 'IFE' && <p style={{ margin: 0, fontSize: 13 }}><strong>Onboard Screen:</strong> {info.ife}</p>}
          {hotspot === 'POWER' && <p style={{ margin: 0, fontSize: 13 }}><strong>Power &amp; Charging:</strong> {info.power}</p>}
          {hotspot === 'MEAL' && <p style={{ margin: 0, fontSize: 13 }}><strong>Meals &amp; Allergens:</strong> {info.meal}</p>}
        </div>
      </div>
    </div>
  );
}
