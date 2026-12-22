import { useState } from 'react';
import { User, Download, LogOut, Plus, Trash2, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { ASSISTANCE_OPTIONS, MEAL_OPTIONS } from '../data/catalog';

interface SavedTraveller {
  id: string;
  fullName: string;
  relation: string;
  dob: string;
}

interface Props {
  token: string;
  userName: string;
  userEmail: string;
  consentMarketing: boolean;
  onToggleConsent: (v: boolean) => void;
  onRequireSignIn: () => void;
  onLogoutAll: () => Promise<void>;
  onSignOut: () => void;
}

export function ProfilePage({
  token,
  userName,
  userEmail,
  consentMarketing,
  onToggleConsent,
  onRequireSignIn,
  onLogoutAll,
  onSignOut,
}: Props) {
  const [phone, setPhone] = useState(() => localStorage.getItem('ba2_prof_phone') || '');
  const [nationality, setNationality] = useState(() => localStorage.getItem('ba2_prof_nat') || 'India');
  const [dob, setDob] = useState(() => localStorage.getItem('ba2_prof_dob') || '');
  const [seatPref, setSeatPref] = useState(() => localStorage.getItem('ba2_prof_seat') || 'Window');
  const [mealPref, setMealPref] = useState(() => localStorage.getItem('ba2_prof_meal') || MEAL_OPTIONS[0]);
  const [assistPref, setAssistPref] = useState(() => localStorage.getItem('ba2_prof_assist') || 'None');
  const [savedMsg, setSavedMsg] = useState('');

  const [travellers, setTravellers] = useState<SavedTraveller[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('ba2_prof_travellers') || '[]');
    } catch {
      return [];
    }
  });
  const [newName, setNewName] = useState('');
  const [newRel, setNewRel] = useState('Family');
  const [newDob, setNewDob] = useState('');

  function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    localStorage.setItem('ba2_prof_phone', phone);
    localStorage.setItem('ba2_prof_nat', nationality);
    localStorage.setItem('ba2_prof_dob', dob);
    localStorage.setItem('ba2_prof_seat', seatPref);
    localStorage.setItem('ba2_prof_meal', mealPref);
    localStorage.setItem('ba2_prof_assist', assistPref);
    setSavedMsg('Profile preferences saved cleanly to your account workspace.');
    setTimeout(() => setSavedMsg(''), 3500);
  }

  function addTraveller(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    const next = [...travellers, { id: String(Date.now()), fullName: newName.trim(), relation: newRel, dob: newDob }];
    setTravellers(next);
    localStorage.setItem('ba2_prof_travellers', JSON.stringify(next));
    setNewName('');
    setNewDob('');
  }

  function removeTraveller(id: string) {
    const next = travellers.filter((t) => t.id !== id);
    setTravellers(next);
    localStorage.setItem('ba2_prof_travellers', JSON.stringify(next));
  }

  function exportPersonalData() {
    const blob = new Blob(
      [
        JSON.stringify(
          { userName, userEmail, phone, nationality, dob, seatPref, mealPref, assistPref, consentMarketing, travellers },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bharat-airlines-personal-data.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!token) {
    return (
      <section className="surface-card" style={{ textAlign: 'center', padding: 48 }}>
        <User size={34} color="var(--accent)" />
        <h1 style={{ fontSize: 32, marginTop: 12 }}>Your Traveller Profile</h1>
        <p style={{ fontSize: 14, color: 'var(--ink-secondary)', maxWidth: 460, margin: '8px auto 18px' }}>
          Sign in to manage personal details, saved family passengers, meal &amp; seat preferences, privacy consent, and session security.
        </p>
        <button className="btn-primary" onClick={onRequireSignIn}>Sign In or Create Account</button>
      </section>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <section className="surface-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          <div>
            <div className="pill pill-accent" style={{ marginBottom: 8 }}>Account Profile</div>
            <h1 style={{ fontSize: 34 }}>{userName}</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ink-secondary)' }}>{userEmail}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn-outline" onClick={exportPersonalData} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Download size={14} /> Export My Data
            </button>
            <button type="button" className="btn-outline" onClick={() => void onLogoutAll()} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <LogOut size={14} /> Sign Out All Devices
            </button>
            <button type="button" className="btn-primary" onClick={onSignOut}>Sign Out</button>
          </div>
        </div>
      </section>

      {savedMsg && (
        <div className="surface-card" style={{ borderColor: '#B7DEC9', background: 'var(--success-bg)', color: 'var(--success)', padding: 14, display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <CheckCircle2 size={15} /> {savedMsg}
        </div>
      )}

      <form onSubmit={saveProfile} className="surface-card" style={{ display: 'grid', gap: 16 }}>
        <h2 style={{ fontSize: 24 }}>Personal Details &amp; Travel Preferences</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          <div>
            <label className="field-label">Mobile Number</label>
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98XXXXXXXX" />
          </div>
          <div>
            <label className="field-label">Nationality</label>
            <input className="input" value={nationality} onChange={(e) => setNationality(e.target.value)} />
          </div>
          <div>
            <label className="field-label">Date of Birth</label>
            <input type="date" className="input" value={dob} onChange={(e) => setDob(e.target.value)} />
          </div>
          <div>
            <label className="field-label">Seat Preference</label>
            <select className="input" value={seatPref} onChange={(e) => setSeatPref(e.target.value)}>
              <option value="Window">Window</option>
              <option value="Aisle">Aisle</option>
              <option value="Extra Legroom">Extra Legroom</option>
            </select>
          </div>
          <div>
            <label className="field-label">Meal Preference</label>
            <select className="input" value={mealPref} onChange={(e) => setMealPref(e.target.value)}>
              {MEAL_OPTIONS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="field-label">Special Assistance</label>
            <select className="input" value={assistPref} onChange={(e) => setAssistPref(e.target.value)}>
              <option value="None">None</option>
              {ASSISTANCE_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
        </div>
        <button type="submit" className="btn-primary" style={{ justifySelf: 'start' }}>Save Preferences</button>
      </form>

      <section className="surface-card" style={{ display: 'grid', gap: 14 }}>
        <h2 style={{ fontSize: 24 }}>Saved Family &amp; Companions</h2>
        <form onSubmit={addTraveller} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, alignItems: 'end' }}>
          <div>
            <label className="field-label">Full Name (as in passport)</label>
            <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Traveller name" required />
          </div>
          <div>
            <label className="field-label">Relationship</label>
            <select className="input" value={newRel} onChange={(e) => setNewRel(e.target.value)}>
              <option value="Family">Family</option>
              <option value="Spouse">Spouse</option>
              <option value="Child">Child</option>
              <option value="Colleague">Colleague</option>
            </select>
          </div>
          <div>
            <label className="field-label">Date of Birth</label>
            <input type="date" className="input" value={newDob} onChange={(e) => setNewDob(e.target.value)} />
          </div>
          <button type="submit" className="btn-outline" style={{ height: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Plus size={14} /> Add Traveller
          </button>
        </form>

        {travellers.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--ink-muted)', margin: 0 }}>No saved companions yet.</p>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {travellers.map((tr) => (
              <div key={tr.id} style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 13 }}><strong>{tr.fullName}</strong> · {tr.relation} {tr.dob ? `· DOB ${tr.dob}` : ''}</span>
                <button type="button" className="btn-outline" style={{ padding: '4px 8px' }} onClick={() => removeTraveller(tr.id)} aria-label={`Remove ${tr.fullName}`}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="surface-card">
        <h2 style={{ fontSize: 22, marginBottom: 8 }}>Privacy &amp; Consent</h2>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
          <input type="checkbox" checked={consentMarketing} onChange={(e) => onToggleConsent(e.target.checked)} />
          <ShieldCheck size={16} color="var(--success)" />
          I consent to receive optional fare notifications (withdraw anytime).
        </label>
      </section>
    </div>
  );
}
