import { useState } from 'react';
import { Building2, Award, Gift, ShieldCheck, Search, Accessibility, Plus, Trash2, CheckCircle2, Clock } from 'lucide-react';
import { FAQS, LAYOVER_TIERS, LOYALTY_TIERS } from '../data/catalog';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:4000/api/v1';

export function CorporatePage() {
  const [companyName, setCompanyName] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [annualTrips, setAnnualTrips] = useState(120);
  const [avgTicketINR, setAvgTicketINR] = useState(18000);
  const [hotelCapINR, setHotelCapINR] = useState(6500);
  const [submitted, setSubmitted] = useState(false);

  const annualSpend = annualTrips * avgTicketINR;
  const discountPct = annualTrips >= 200 ? 15 : annualTrips >= 80 ? 12 : 10;
  const estimatedSaving = Math.round((annualSpend * discountPct) / 100);

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <section className="surface-card">
        <div className="pill pill-accent" style={{ marginBottom: 10 }}>Enterprise Travel</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Building2 size={24} color="var(--brand)" />
          <h1 style={{ fontSize: 34 }}>Corporate Travel Desk</h1>
        </div>
        <p style={{ fontSize: 14, color: 'var(--ink-secondary)', marginTop: 8, maxWidth: 680 }}>
          Estimate your annual corporate contract savings (10–15% band), set city hotel caps, and submit a company onboarding request.
        </p>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18 }}>
        <section className="surface-card" style={{ display: 'grid', gap: 14 }}>
          <h2 style={{ fontSize: 24 }}>Contract Savings Estimator</h2>
          <div>
            <label className="field-label">Annual Employee Trips: {annualTrips}</label>
            <input type="range" min={20} max={500} step={10} value={annualTrips} onChange={(e) => setAnnualTrips(Number(e.target.value))} style={{ width: '100%' }} />
          </div>
          <div>
            <label className="field-label">Avg. Ticket Value: ₹{avgTicketINR.toLocaleString('en-IN')}</label>
            <input type="range" min={6000} max={60000} step={1000} value={avgTicketINR} onChange={(e) => setAvgTicketINR(Number(e.target.value))} style={{ width: '100%' }} />
          </div>
          <div>
            <label className="field-label">Max Hotel Cap / Night: ₹{hotelCapINR.toLocaleString('en-IN')}</label>
            <input type="range" min={3000} max={20000} step={500} value={hotelCapINR} onChange={(e) => setHotelCapINR(Number(e.target.value))} style={{ width: '100%' }} />
          </div>
          <div style={{ padding: 16, borderRadius: 12, background: 'var(--accent-soft)', border: '1px solid #DECBA2' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#6B521F', textTransform: 'uppercase' }}>Estimated 5-Year Contract Rate</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--brand)' }}>{discountPct}% Corporate Discount</div>
            <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 4 }}>
              Est. annual savings: <strong>₹{estimatedSaving.toLocaleString('en-IN')}</strong> on ₹{annualSpend.toLocaleString('en-IN')} spend.
            </div>
          </div>
        </section>

        <form
          className="surface-card"
          style={{ display: 'grid', gap: 12, alignContent: 'start' }}
          onSubmit={(e) => {
            e.preventDefault();
            setSubmitted(true);
          }}
        >
          <h2 style={{ fontSize: 24 }}>Request Company Onboarding</h2>
          <div>
            <label className="field-label">Company Legal Name</label>
            <input className="input" value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="e.g. Horizon Tech Pvt Ltd" required />
          </div>
          <div>
            <label className="field-label">GST Number</label>
            <input className="input" value={gstNumber} onChange={(e) => setGstNumber(e.target.value.toUpperCase())} placeholder="24ABCDE1234F1Z5" maxLength={15} required />
          </div>
          <button type="submit" className="btn-primary">Submit Corporate Inquiry</button>
          {submitted && (
            <div style={{ padding: 12, borderRadius: 10, background: 'var(--success-bg)', color: 'var(--success)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={15} /> Inquiry recorded for {companyName} ({gstNumber}). Hotel policy cap: ₹{hotelCapINR.toLocaleString('en-IN')}.
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

export function LoyaltyPage({ flownTripsCount = 0 }: { flownTripsCount?: number }) {
  const [family, setFamily] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('ba2_family_pool') || '[]');
    } catch {
      return [];
    }
  });
  const [memberName, setMemberName] = useState('');
  const [redeemMiles, setRedeemMiles] = useState(5000);

  const earnedMiles = flownTripsCount * 1100;
  const nextTierTarget = 25000;
  const progressPct = Math.min(100, Math.round((earnedMiles / nextTierTarget) * 100));
  const redeemValueINR = Math.round(redeemMiles * 0.45);

  function addMember(e: React.FormEvent) {
    e.preventDefault();
    if (!memberName.trim()) return;
    const next = [...family, memberName.trim()];
    setFamily(next);
    localStorage.setItem('ba2_family_pool', JSON.stringify(next));
    setMemberName('');
  }

  function removeMember(idx: number) {
    const next = family.filter((_, i) => i !== idx);
    setFamily(next);
    localStorage.setItem('ba2_family_pool', JSON.stringify(next));
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <section className="surface-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
          <div>
            <div className="pill pill-accent" style={{ marginBottom: 10 }}>Frequent Flyer</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Award size={24} color="var(--accent)" />
              <h1 style={{ fontSize: 34 }}>Bharat Miles Dashboard</h1>
            </div>
            <p style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 6 }}>
              Miles accrue strictly after paid and flown travel. Cancelled or refunded tickets earn zero miles.
            </p>
          </div>
          <div style={{ padding: 16, borderRadius: 14, background: 'var(--bg-subtle)', border: '1px solid var(--border)', minWidth: 220 }}>
            <div className="field-label" style={{ marginBottom: 2 }}>Current Balance</div>
            <div style={{ fontSize: 30, fontWeight: 700, color: 'var(--brand)' }}>{earnedMiles.toLocaleString('en-IN')} mi</div>
            <div style={{ height: 6, borderRadius: 999, background: '#E5E0D8', overflow: 'hidden', marginTop: 8 }}>
              <div style={{ width: `${progressPct}%`, height: '100%', background: 'var(--accent)' }} />
            </div>
            <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 4 }}>{progressPct}% to Gold Lotus (25,000 mi)</div>
          </div>
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 18 }}>
        <section className="surface-card" style={{ display: 'grid', gap: 12 }}>
          <h2 style={{ fontSize: 22 }}>Family Miles Pooling</h2>
          <form onSubmit={addMember} style={{ display: 'flex', gap: 8 }}>
            <input className="input" value={memberName} onChange={(e) => setMemberName(e.target.value)} placeholder="Add family member name" required />
            <button type="submit" className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Plus size={14} /> Add
            </button>
          </form>
          {family.length === 0 ? (
            <p style={{ fontSize: 13, color: 'var(--ink-muted)', margin: 0 }}>Pool miles together with nominated family members.</p>
          ) : (
            <div style={{ display: 'grid', gap: 6 }}>
              {family.map((m, i) => (
                <div key={`${m}-${i}`} style={{ padding: 10, borderRadius: 10, background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                  <span>{m}</span>
                  <button type="button" className="btn-outline" style={{ padding: '4px 8px' }} onClick={() => removeMember(i)} aria-label={`Remove ${m}`}>
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="surface-card" style={{ display: 'grid', gap: 12 }}>
          <h2 style={{ fontSize: 22 }}>Redemption Estimator</h2>
          <label className="field-label">Miles to Redeem: {redeemMiles.toLocaleString('en-IN')}</label>
          <input type="range" min={1000} max={50000} step={1000} value={redeemMiles} onChange={(e) => setRedeemMiles(Number(e.target.value))} />
          <div style={{ padding: 14, borderRadius: 12, background: 'var(--accent-soft)', border: '1px solid #DECBA2' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#6B521F', textTransform: 'uppercase' }}>Approx. Fare Credit</div>
            <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--brand)' }}>₹{redeemValueINR.toLocaleString('en-IN')}</div>
          </div>
        </section>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
        {LOYALTY_TIERS.map((tier) => (
          <article key={tier.name} className="surface-card">
            <div className="pill" style={{ marginBottom: 10 }}>{tier.threshold}</div>
            <h2 style={{ fontSize: 24 }}>{tier.name}</h2>
            <p style={{ fontSize: 14, color: 'var(--ink-secondary)', marginTop: 8, lineHeight: 1.6 }}>{tier.benefits}</p>
          </article>
        ))}
      </div>
    </div>
  );
}

export function OffersAndLayoverPage() {
  const [hub, setHub] = useState<'DEL' | 'BOM' | 'BLR'>('DEL');
  const [hours, setHours] = useState(6);
  const [hasValidVisa, setHasValidVisa] = useState(false);

  const matchedTier = hours < 4 ? LAYOVER_TIERS[0] : hours <= 8 ? LAYOVER_TIERS[1] : LAYOVER_TIERS[2];
  const tourEligible = hours >= 6 && hasValidVisa;

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <section className="surface-card">
        <div className="pill pill-accent" style={{ marginBottom: 10 }}>Bharat Signature</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Gift size={24} color="var(--brand)" />
          <h1 style={{ fontSize: 34 }}>Interactive Hub Layover Planner</h1>
        </div>
        <p style={{ fontSize: 14, color: 'var(--ink-secondary)', marginTop: 8, maxWidth: 680 }}>
          Check your lounge tier, rest-room eligibility, and optional guided city tour access before you travel.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginTop: 18, alignItems: 'end' }}>
          <div>
            <label className="field-label">Transit Hub</label>
            <select className="input" value={hub} onChange={(e) => setHub(e.target.value as 'DEL' | 'BOM' | 'BLR')}>
              <option value="DEL">DEL — New Delhi</option>
              <option value="BOM">BOM — Mumbai</option>
              <option value="BLR">BLR — Bengaluru</option>
            </select>
          </div>
          <div>
            <label className="field-label">Layover Duration: {hours} hours</label>
            <input type="range" min={1} max={18} value={hours} onChange={(e) => setHours(Number(e.target.value))} style={{ width: '100%' }} />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer', paddingBottom: 8 }}>
            <input type="checkbox" checked={hasValidVisa} onChange={(e) => setHasValidVisa(e.target.checked)} />
            Passport &amp; visa allow airport exit
          </label>
        </div>

        <div style={{ marginTop: 18, padding: 18, borderRadius: 14, background: 'var(--accent-soft)', border: '1px solid #DECBA2' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <div>
              <div className="pill" style={{ marginBottom: 6 }}><Clock size={12} /> {hub} · {matchedTier.duration}</div>
              <h2 style={{ fontSize: 24 }}>{matchedTier.title}</h2>
              <p style={{ fontSize: 13, color: 'var(--ink-secondary)', margin: '6px 0 0' }}>{matchedTier.details}</p>
            </div>
            <span className={tourEligible ? 'pill pill-success' : 'pill'}>
              {tourEligible ? 'City tour eligible' : 'Stay airside / visa required for city tour'}
            </span>
          </div>
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 14 }}>
        {LAYOVER_TIERS.map((tier) => (
          <article key={tier.duration} className="surface-card">
            <div className="pill pill-accent" style={{ marginBottom: 8 }}>{tier.duration}</div>
            <h3 style={{ fontSize: 21 }}>{tier.title}</h3>
            <p style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 6, lineHeight: 1.6 }}>{tier.details}</p>
          </article>
        ))}
      </div>
    </div>
  );
}

export function HelpAndLegalPage({
  token,
  consentMarketing,
  onToggleConsent,
  onRequireSignIn,
}: {
  token?: string;
  consentMarketing: boolean;
  onToggleConsent: (v: boolean) => void;
  onRequireSignIn?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [caseType, setCaseType] = useState<'SPECIAL_ASSISTANCE' | 'COMPLAINT' | 'LOST_BAGGAGE'>('SPECIAL_ASSISTANCE');
  const [pnr, setPnr] = useState('');
  const [description, setDescription] = useState('');
  const [caseFeedback, setCaseFeedback] = useState('');
  const [caseError, setCaseError] = useState('');

  const filteredFaqs = FAQS.filter(
    (f) => f.q.toLowerCase().includes(query.toLowerCase()) || f.a.toLowerCase().includes(query.toLowerCase())
  );

  async function submitCareCase(e: React.FormEvent) {
    e.preventDefault();
    setCaseFeedback('');
    setCaseError('');
    if (!token) {
      if (onRequireSignIn) onRequireSignIn();
      setCaseError('Please sign in first to submit a tracked service request.');
      return;
    }
    try {
      const caseCode = `SR-${Date.now().toString().slice(-6)}`;
      const res = await fetch(`${API_BASE}/service-recovery`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          caseCode,
          pnr: pnr.trim() || undefined,
          caseType,
          category: caseType,
          severity: caseType === 'LOST_BAGGAGE' ? 'HIGH' : 'MEDIUM',
          description: description.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to submit request.');
      setCaseFeedback(`Request ${json.data.caseCode} logged in the operations desk.`);
      setDescription('');
      setPnr('');
    } catch (err) {
      setCaseError((err as Error).message);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <section className="surface-card">
        <div className="pill pill-accent" style={{ marginBottom: 10 }}>Passenger Care</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Accessibility size={24} color="var(--brand)" />
          <h1 style={{ fontSize: 34 }}>Help, Accessibility &amp; Legal Rights</h1>
        </div>
        <p style={{ fontSize: 14, color: 'var(--ink-secondary)', marginTop: 8, maxWidth: 680 }}>
          Search answers, submit tracked special assistance or baggage requests straight to the backend, and manage privacy consent.
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, maxWidth: 420 }}>
          <Search size={16} color="var(--accent)" />
          <input className="input" placeholder="Search FAQs..." value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </section>

      <section className="surface-card" style={{ display: 'grid', gap: 14 }}>
        {filteredFaqs.map((f) => (
          <div key={f.q} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
            <h3 style={{ fontSize: 20 }}>{f.q}</h3>
            <p style={{ fontSize: 14, color: 'var(--ink-secondary)', margin: '6px 0 0', lineHeight: 1.6 }}>{f.a}</p>
          </div>
        ))}
      </section>

      <form onSubmit={submitCareCase} className="surface-card" style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ fontSize: 24 }}>Submit Assistance, Complaint or Lost Baggage Case</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
          <div>
            <label className="field-label">Request Type</label>
            <select className="input" value={caseType} onChange={(e) => setCaseType(e.target.value as typeof caseType)}>
              <option value="SPECIAL_ASSISTANCE">Special Assistance</option>
              <option value="COMPLAINT">Service Complaint</option>
              <option value="LOST_BAGGAGE">Lost Baggage</option>
            </select>
          </div>
          <div>
            <label className="field-label">Booking Reference (Optional)</label>
            <input className="input" value={pnr} onChange={(e) => setPnr(e.target.value.toUpperCase())} placeholder="BH..." />
          </div>
        </div>
        <div>
          <label className="field-label">Details</label>
          <textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe how our team can help..." required minLength={5} />
        </div>
        <button type="submit" className="btn-primary" style={{ justifySelf: 'start' }}>Submit Request</button>
        {caseFeedback && <div style={{ fontSize: 13, color: 'var(--success)', fontWeight: 600 }}>{caseFeedback}</div>}
        {caseError && <div style={{ fontSize: 13, color: 'var(--danger)' }}>{caseError}</div>}
      </form>

      <section className="surface-card">
        <h2 style={{ fontSize: 24, marginBottom: 10 }}>Privacy &amp; Consent Settings</h2>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
          <input type="checkbox" checked={consentMarketing} onChange={(e) => onToggleConsent(e.target.checked)} />
          <ShieldCheck size={16} color="var(--success)" />
          I consent to receive optional fare alerts and partner offers (you may withdraw consent at any time).
        </label>
        <p style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 12 }}>
          Passengers remain responsible for verifying official passport, visa, health, and transit entry requirements prior to departure.
        </p>
      </section>
    </div>
  );
}
