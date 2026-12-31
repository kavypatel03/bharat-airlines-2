import { useEffect, useState } from 'react';

type ApiFn = <T>(path: string, init?: RequestInit) => Promise<T>;

const panelStyle: React.CSSProperties = {
  padding: 16,
  borderRadius: 12,
  background: 'var(--bg)',
  border: '1px solid var(--border)',
  marginBottom: 16,
};
const gridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
  gap: 10,
  alignItems: 'end',
};
const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--text-muted)',
  marginBottom: 4,
  textTransform: 'uppercase',
};

export function PublishFlightPanel({ apiFetch, onDone }: { apiFetch: ApiFn; onDone: (msg: string) => void }) {
  const [flightNumber, setFlightNumber] = useState('BH510');
  const [origin, setOrigin] = useState('BOM');
  const [dest, setDest] = useState('SIN');
  const [aircraftRegistration, setAircraftRegistration] = useState('');
  const [fleetOptions, setFleetOptions] = useState<Array<{ registration: string; modelCode: string; operationalStatus: string }>>([]);
  const [model, setModel] = useState('A350-900');
  const [seats, setSeats] = useState(280);
  const [fare, setFare] = useState(18500);
  const [peFare, setPeFare] = useState<number>(Math.round(18500 * 1.95));
  const [bizFare, setBizFare] = useState<number>(Math.round(18500 * 3.4));
  const [customClassFares, setCustomClassFares] = useState(false);
  const [departureUtc, setDepartureUtc] = useState(() =>
    new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 16)
  );
  const [arrivalUtc, setArrivalUtc] = useState(() =>
    new Date(Date.now() + 10 * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 16)
  );
  const [createReturnLeg, setCreateReturnLeg] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void apiFetch<{ data?: { aircraft?: Array<{ registration: string; modelCode: string; operationalStatus: string }> } }>('/fleet/aircraft')
      .then((res) => {
        const list = res.data?.aircraft ?? [];
        setFleetOptions(list);
        const ready = list.find((a) => a.operationalStatus === 'READY') ?? list[0];
        if (ready) {
          setAircraftRegistration(ready.registration);
          setModel(ready.modelCode);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const dep = new Date(`${departureUtc}:00Z`);
      const arr = new Date(`${arrivalUtc}:00Z`);
      if (!Number.isFinite(dep.getTime()) || !Number.isFinite(arr.getTime()) || arr <= dep || dep <= new Date()) {
        throw new Error('Enter a future departure and an arrival after departure (UTC).');
      }
      await apiFetch('/flights', {
        method: 'POST',
        body: JSON.stringify({
          flightNumber,
          originIata: origin,
          destinationIata: dest,
          departureUtc: dep.toISOString(),
          arrivalUtc: arr.toISOString(),
          aircraftRegistration: aircraftRegistration || 'VT-BHA',
          aircraftModel: model,
          seatsTotal: Number(seats),
          baseFareINR: Number(fare),
          premiumEconomyFareINR: Number(peFare),
          businessFareINR: Number(bizFare),
          gstRatePct: 5,
          createReturnLeg,
        }),
      });
      onDone(
        createReturnLeg
          ? `Published ${flightNumber} (${origin} → ${dest}) + paired return leg (${dest} → ${origin}). Both are LIVE on Customer Web!`
          : `Published ${flightNumber} (${origin} → ${dest}). It is now LIVE & bookable on Customer Web!`
      );
    } catch (err) {
      onDone((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={panelStyle}>
      <h3 style={{ fontSize: 18, marginBottom: 10 }}>Publish New Live Flight (Syncs to Customer Web)</h3>
      <div style={gridStyle}>
        <div><label style={labelStyle}>Flight No.</label><input className="input" value={flightNumber} onChange={(e) => setFlightNumber(e.target.value.toUpperCase())} required /></div>
        <div><label style={labelStyle}>Origin IATA</label><input className="input" maxLength={3} pattern="[A-Za-z]{3}" value={origin} onChange={(e) => setOrigin(e.target.value.toUpperCase())} required /></div>
        <div><label style={labelStyle}>Destination IATA</label><input className="input" maxLength={3} pattern="[A-Za-z]{3}" value={dest} onChange={(e) => setDest(e.target.value.toUpperCase())} required /></div>
        <div>
          <label style={labelStyle}>Departure (UTC)</label>
          <input
            className="input"
            type="datetime-local"
            value={departureUtc}
            onChange={(e) => {
              const nextDeparture = e.target.value;
              setDepartureUtc(nextDeparture);
              const departure = new Date(`${nextDeparture}:00Z`);
              if (Number.isFinite(departure.getTime())) {
                setArrivalUtc(new Date(departure.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16));
              }
            }}
            required
          />
        </div>
        <div><label style={labelStyle}>Arrival (UTC)</label><input className="input" type="datetime-local" value={arrivalUtc} onChange={(e) => setArrivalUtc(e.target.value)} required /></div>
        <div>
          <label style={labelStyle}>Aircraft (Live Fleet)</label>
          {fleetOptions.length > 0 ? (
            <select
              className="input"
              value={aircraftRegistration}
              onChange={(e) => {
                const reg = e.target.value;
                setAircraftRegistration(reg);
                const found = fleetOptions.find((a) => a.registration === reg);
                if (found) setModel(found.modelCode);
              }}
            >
              {fleetOptions.map((a) => (
                <option key={a.registration} value={a.registration}>
                  {a.registration} · {a.modelCode} ({a.operationalStatus})
                </option>
              ))}
            </select>
          ) : (
            <select className="input" value={model} onChange={(e) => setModel(e.target.value)}>
              <option value="A320neo">A320neo</option>
              <option value="B787-9">B787-9</option>
              <option value="A350-900">A350-900</option>
              <option value="B777-300ER">B777-300ER</option>
            </select>
          )}
        </div>
        <div><label style={labelStyle}>Seats</label><input className="input" type="number" min={10} max={500} value={seats} onChange={(e) => setSeats(Number(e.target.value))} required /></div>
        <div>
          <label style={labelStyle}>Economy Base (₹ · 5% GST)</label>
          <input
            className="input"
            type="number"
            min={1000}
            value={fare}
            onChange={(e) => {
              const nextEco = Number(e.target.value);
              setFare(nextEco);
              if (!customClassFares) {
                setPeFare(Math.round(nextEco * 1.95));
                setBizFare(Math.round(nextEco * 3.4));
              }
            }}
            required
          />
        </div>
        <div>
          <label style={labelStyle}>Prem Eco Base (₹ · 12% GST)</label>
          <input
            className="input"
            type="number"
            min={1500}
            value={peFare}
            onChange={(e) => {
              setCustomClassFares(true);
              setPeFare(Number(e.target.value));
            }}
            required
          />
        </div>
        <div>
          <label style={labelStyle}>Business Base (₹ · 12% GST)</label>
          <input
            className="input"
            type="number"
            min={2500}
            value={bizFare}
            onChange={(e) => {
              setCustomClassFares(true);
              setBizFare(Number(e.target.value));
            }}
            required
          />
        </div>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Publishing...' : 'Publish Live Flight'}</button>
      </div>
      <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--text-muted)' }}>
        Customer Web Totals (incl. GST): Economy <strong style={{ color: 'var(--text)' }}>₹{Math.round(fare * 1.05).toLocaleString('en-IN')}</strong>
        {' · '}Prem Eco <strong style={{ color: 'var(--text)' }}>₹{Math.round(peFare * 1.12).toLocaleString('en-IN')}</strong>
        {' · '}Business <strong style={{ color: 'var(--text)' }}>₹{Math.round(bizFare * 1.12).toLocaleString('en-IN')}</strong>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text)', cursor: 'pointer' }}>
          <input type="checkbox" checked={createReturnLeg} onChange={(e) => setCreateReturnLeg(e.target.checked)} />
          Auto-create paired return flight ({dest} → {origin}) after aircraft turnaround
        </label>
        <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>
          Enter scheduled times in UTC. Published legs with valid transfer windows are combined into bookable connections automatically.
        </p>
      </div>
    </form>
  );
}

export function HazardReportPanel({ apiFetch, onDone }: { apiFetch: ApiFn; onDone: (msg: string) => void }) {
  const [station, setStation] = useState('DEL');
  const [category, setCategory] = useState('GROUND_OPS');
  const [severity, setSeverity] = useState(3);
  const [likelihood, setLikelihood] = useState(2);
  const [confidential, setConfidential] = useState(true);
  const [desc, setDesc] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const code = `HAZ-${Date.now().toString().slice(-5)}`;
      await apiFetch('/sms/hazards', {
        method: 'POST',
        body: JSON.stringify({
          reportCode: code,
          confidential,
          nonPunitiveRequested: true,
          stationOrRoute: station,
          category,
          description: desc,
          severity: Number(severity),
          likelihood: Number(likelihood),
          riskOwner: 'Chief Safety Officer',
        }),
      });
      setDesc('');
      onDone(`Immutable safety report ${code} logged (Risk Score ${severity * likelihood}/25).`);
    } catch (err) {
      onDone((err as Error).message);
    }
  }

  return (
    <form onSubmit={submit} style={panelStyle}>
      <h3 style={{ fontSize: 18, marginBottom: 10 }}>Submit Immutable Hazard Report (SMS)</h3>
      <div style={gridStyle}>
        <div><label style={labelStyle}>Station / Route</label><input className="input" value={station} onChange={(e) => setStation(e.target.value.toUpperCase())} required /></div>
        <div>
          <label style={labelStyle}>Category</label>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="GROUND_OPS">Ground Ops</option>
            <option value="FLIGHT_OPS">Flight Ops</option>
            <option value="MAINTENANCE">Maintenance</option>
            <option value="CABIN">Cabin</option>
            <option value="SECURITY">Security</option>
          </select>
        </div>
        <div><label style={labelStyle}>Severity (1–5)</label><input className="input" type="number" min={1} max={5} value={severity} onChange={(e) => setSeverity(Number(e.target.value))} /></div>
        <div><label style={labelStyle}>Likelihood (1–5)</label><input className="input" type="number" min={1} max={5} value={likelihood} onChange={(e) => setLikelihood(Number(e.target.value))} /></div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, paddingBottom: 8 }}>
          <input type="checkbox" checked={confidential} onChange={(e) => setConfidential(e.target.checked)} /> Confidential
        </label>
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
        <input className="input" placeholder="Describe the hazard clearly (cannot be edited or deleted once saved)..." value={desc} onChange={(e) => setDesc(e.target.value)} minLength={5} required />
        <button type="submit" className="btn-primary" style={{ whiteSpace: 'nowrap' }}>Log Hazard</button>
      </div>
    </form>
  );
}

export function LogDefectPanel({ apiFetch, onDone }: { apiFetch: ApiFn; onDone: (msg: string) => void }) {
  const [reg, setReg] = useState('VT-BHA');
  const [severity, setSeverity] = useState('NO_GO');
  const [melRef, setMelRef] = useState('');
  const [desc, setDesc] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const code = `DEF-${Date.now().toString().slice(-4)}`;
      await apiFetch(`/airworthiness/${reg}/defects`, {
        method: 'POST',
        body: JSON.stringify({
          defectCode: code,
          logType: 'TECH_LOG',
          description: desc,
          severity,
          melCdlReference: melRef.trim() || undefined,
        }),
      });
      setDesc('');
      onDone(`Logged ${severity} defect ${code} on ${reg}. Click "Check Dispatch" to verify hard block!`);
    } catch (err) {
      onDone((err as Error).message);
    }
  }

  return (
    <form onSubmit={submit} style={panelStyle}>
      <h3 style={{ fontSize: 18, marginBottom: 10 }}>Log Tech / Cabin Defect</h3>
      <div style={gridStyle}>
        <div><label style={labelStyle}>Tail Reg</label><input className="input" value={reg} onChange={(e) => setReg(e.target.value.toUpperCase())} required /></div>
        <div>
          <label style={labelStyle}>Severity</label>
          <select className="input" value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="NO_GO">NO_GO (Blocks Dispatch)</option>
            <option value="MEL_DEFERRED">MEL_DEFERRED (Needs Ref)</option>
            <option value="MINOR_INFO">MINOR_INFO</option>
          </select>
        </div>
        <div><label style={labelStyle}>MEL/CDL Ref (if deferred)</label><input className="input" placeholder="e.g. MEL-21-50-01" value={melRef} onChange={(e) => setMelRef(e.target.value)} /></div>
        <div><label style={labelStyle}>Defect Description</label><input className="input" placeholder="Hydraulic warning light..." value={desc} onChange={(e) => setDesc(e.target.value)} required /></div>
        <button type="submit" className="btn-primary">Log Defect</button>
      </div>
    </form>
  );
}

export function JournalEntryPanel({ apiFetch, onDone }: { apiFetch: ApiFn; onDone: (msg: string) => void }) {
  const [debitAcc, setDebitAcc] = useState('1010');
  const [creditAcc, setCreditAcc] = useState('3010');
  const [amount, setAmount] = useState(500000);
  const [desc, setDesc] = useState('Capital infusion');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/ledger/entries', {
        method: 'POST',
        headers: { 'Idempotency-Key': `je-ui-${Date.now()}` },
        body: JSON.stringify({
          description: desc,
          sourceModule: 'MD_COMMAND_CENTER',
          lines: [
            { accountCode: debitAcc, debitINR: Number(amount), creditINR: 0 },
            { accountCode: creditAcc, debitINR: 0, creditINR: Number(amount) },
          ],
        }),
      });
      onDone(`Posted balanced journal entry: Dr ${debitAcc} / Cr ${creditAcc} ₹${Number(amount).toLocaleString('en-IN')}.`);
    } catch (err) {
      onDone((err as Error).message);
    }
  }

  return (
    <form onSubmit={submit} style={panelStyle}>
      <h3 style={{ fontSize: 18, marginBottom: 10 }}>Post Balanced Double-Entry Journal Entry</h3>
      <div style={gridStyle}>
        <div>
          <label style={labelStyle}>Debit Account</label>
          <select className="input" value={debitAcc} onChange={(e) => setDebitAcc(e.target.value)}>
            <option value="1010">1010 — Cash &amp; Bank</option>
            <option value="5010">5010 — Fuel Expense</option>
            <option value="5020">5020 — Maintenance</option>
            <option value="5030">5030 — Crew Salaries</option>
            <option value="2100">2100 — Deferred Ticket Rev</option>
          </select>
        </div>
        <div>
          <label style={labelStyle}>Credit Account</label>
          <select className="input" value={creditAcc} onChange={(e) => setCreditAcc(e.target.value)}>
            <option value="3010">3010 — Share Capital</option>
            <option value="1010">1010 — Cash &amp; Bank</option>
            <option value="2100">2100 — Deferred Ticket Rev</option>
            <option value="4010">4010 — Flown Revenue</option>
            <option value="2500">2500 — Aviation Loans</option>
          </select>
        </div>
        <div><label style={labelStyle}>Amount (₹)</label><input className="input" type="number" min={1} value={amount} onChange={(e) => setAmount(Number(e.target.value))} required /></div>
        <div><label style={labelStyle}>Description</label><input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} required /></div>
        <button type="submit" className="btn-primary">Post Entry</button>
      </div>
    </form>
  );
}

export function CargoBookingPanel({ apiFetch, onDone }: { apiFetch: ApiFn; onDone: (msg: string) => void }) {
  const [category, setCategory] = useState('GENERAL');
  const [weight, setWeight] = useState(120);
  const [dgDecl, setDgDecl] = useState(false);
  const [reviewer, setReviewer] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/cargo/bookings', {
        method: 'POST',
        body: JSON.stringify({
          awbNumber: `AWB-${Date.now().toString().slice(-5)}`,
          flightNumber: 'BH402',
          routeCode: 'DEL-DXB',
          shipperName: 'Export Corp',
          consigneeName: 'Gulf Partner',
          category,
          commodityDescription: `${category} shipment`,
          actualWeightKg: Number(weight),
          volumeCbm: 0.6,
          revenueINR: Number(weight) * 280,
          availableBellyCapacityKg: 1800,
          dgDeclarationOnFile: dgDecl,
          trainedStaffReviewerName: reviewer.trim() || undefined,
        }),
      });
      onDone(`Cargo booking (${category}, ${weight} kg) ACCEPTED.`);
    } catch (err) {
      onDone(`BLOCKED: ${(err as Error).message}`);
    }
  }

  return (
    <form onSubmit={submit} style={panelStyle}>
      <h3 style={{ fontSize: 18, marginBottom: 10 }}>Belly-Hold Cargo &amp; Dangerous Goods Gate</h3>
      <div style={gridStyle}>
        <div>
          <label style={labelStyle}>Category</label>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="GENERAL">General Cargo</option>
            <option value="PHARMA">Pharmaceuticals</option>
            <option value="PERISHABLE">Perishables</option>
            <option value="DANGEROUS_GOODS">Dangerous Goods (Gated)</option>
          </select>
        </div>
        <div><label style={labelStyle}>Weight (kg)</label><input className="input" type="number" min={1} value={weight} onChange={(e) => setWeight(Number(e.target.value))} /></div>
        <div><label style={labelStyle}>DG Reviewer Name</label><input className="input" placeholder="Required for DG" value={reviewer} onChange={(e) => setReviewer(e.target.value)} /></div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, paddingBottom: 8 }}>
          <input type="checkbox" checked={dgDecl} onChange={(e) => setDgDecl(e.target.checked)} /> DG Declaration
        </label>
        <button type="submit" className="btn-primary">Check &amp; Book Cargo</button>
      </div>
    </form>
  );
}

export function AiGovernanceTestPanel({ apiFetch, onDone }: { apiFetch: ApiFn; onDone: (msg: string) => void }) {
  async function runCheck(agentId: string, requestedAction: string, hasVerifiedData: boolean) {
    try {
      await apiFetch(`/ai-governance/${agentId}/action-check`, {
        method: 'POST',
        body: JSON.stringify({ requestedAction, amountINR: 0, hasVerifiedData }),
      });
      onDone(`${agentId} / ${requestedAction}: ALLOWED.`);
    } catch (err) {
      onDone(`${agentId} / ${requestedAction} → BLOCKED: ${(err as Error).message}`);
    }
  }

  return (
    <div style={panelStyle}>
      <h3 style={{ fontSize: 18, marginBottom: 10 }}>Test Live AI Guardrails</h3>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="btn-outline" onClick={() => void runCheck('AI-DISPATCH', 'SAFETY_RELEASE', true)}>
          Try AI Safety Release (Must Block)
        </button>
        <button type="button" className="btn-outline" onClick={() => void runCheck('AI-CFO', 'QUOTE_LIVE_PRICE', false)}>
          Try Unverified Quote (Hallucination Guard)
        </button>
      </div>
    </div>
  );
}
