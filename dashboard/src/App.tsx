import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  Wrench,
  Building2,
  Globe2,
  BookOpen,
  BarChart3,
  Bot,
  Database,
  IndianRupee,
  Clock,
  Sun,
  Moon,
  LogOut,
  Plane,
  Package,
  Play,
  Mic,
} from 'lucide-react';
import { ModuleView, type ReadinessApprovePayload } from './components/ModuleViews';
import { VoiceBoardroomModal } from './components/VoiceBoardroomModal';
import { OccGanttTimeline } from './components/OccGanttTimeline';
import { RouteNetworkMap } from './components/RouteNetworkMap';
import { FleetBoard, type FleetAircraftCard } from './components/FleetBoard';
import { AircraftDetail } from './components/AircraftDetail';
import { LiveMap, type LiveFlightItem } from './components/LiveMap';
import { FinanceHistoryPage, LeasesPage, LoansPage } from './components/FinancePages';
import { OccDesksView } from './components/OccDesksView';
import { apiUrl } from './api';
import {
  AiGovernanceTestPanel,
  CargoBookingPanel,
  HazardReportPanel,
  JournalEntryPanel,
  LogDefectPanel,
  PublishFlightPanel,
} from './components/InteractivePanels';

type TabKey =
  | 'overview'
  | 'inbox'
  | 'workflows'
  | 'agents'
  | 'fleet'
  | 'livemap'
  | 'occdesks'
  | 'autopilot'
  | 'flights'
  | 'readiness'
  | 'sms'
  | 'airworthiness'
  | 'stations'
  | 'traffic'
  | 'ledger'
  | 'loans'
  | 'leases'
  | 'finhistory'
  | 'cargo'
  | 'kpis'
  | 'competitors'
  | 'ai'
  | 'sources'
  | 'costs';

interface Envelope<T> {
  data: T;
  meta: { dataLabel: string; source: string; asOfRealTime: string; simTime?: string };
}

interface OccSnapshot {
  flights: Array<{
    _id: string;
    flightNumber: string;
    originIata: string;
    destinationIata: string;
    departureUtc: string;
    arrivalUtc: string;
    aircraftRegistration: string;
    aircraftModel: string;
    seatsAvailable: number;
    seatsTotal: number;
    status: string;
  }>;
  pendingInboxCount: number;
  mlBookings: number;
  autopilotEnabled: boolean;
  cashINR: number;
  balanced: boolean;
  gatePassed: boolean;
  gateBlockers: number;
  recentLogs: Array<{ agentName: string; action: string; detail: string; dataLabel: string }>;
}

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ key: TabKey; label: string; icon: React.ReactNode }>;
}> = [
  {
    title: 'OPERATIONS DESK',
    items: [
      { key: 'overview', label: 'OCC Overview', icon: <ShieldCheck size={14} /> },
      { key: 'flights', label: 'Flight Watch & Publish', icon: <Plane size={14} /> },
      { key: 'fleet', label: 'Fleet Board', icon: <Plane size={14} /> },
      { key: 'livemap', label: 'Live Map', icon: <Globe2 size={14} /> },
      { key: 'occdesks', label: 'OCC Desks (12)', icon: <ShieldCheck size={14} /> },
      { key: 'stations', label: 'Stations & Slots', icon: <Building2 size={14} /> },
      { key: 'traffic', label: 'Traffic Rights', icon: <Globe2 size={14} /> },
    ],
  },
  {
    title: 'AI & COMMAND',
    items: [
      { key: 'inbox', label: 'Decision Inbox', icon: <AlertTriangle size={14} /> },
      { key: 'workflows', label: 'Workflows', icon: <Play size={14} /> },
      { key: 'agents', label: 'Agents', icon: <Bot size={14} /> },
      { key: 'autopilot', label: '24/7 AI & ML Engine', icon: <Bot size={14} /> },
      { key: 'ai', label: 'AI Governance', icon: <Bot size={14} /> },
    ],
  },
  {
    title: 'SAFETY & FLEET',
    items: [
      { key: 'readiness', label: 'AOC Launch Gate', icon: <AlertTriangle size={14} /> },
      { key: 'sms', label: 'SMS & Hazards', icon: <ShieldCheck size={14} /> },
      { key: 'airworthiness', label: 'MCC / Airworthiness', icon: <Wrench size={14} /> },
      { key: 'cargo', label: 'Cargo & DG Gate', icon: <Package size={14} /> },
    ],
  },
  {
    title: 'FINANCE & DATA',
    items: [
      { key: 'ledger', label: 'Double-Entry GL', icon: <BookOpen size={14} /> },
      { key: 'loans', label: 'Loans & EMIs', icon: <IndianRupee size={14} /> },
      { key: 'leases', label: 'Aircraft Leases', icon: <Plane size={14} /> },
      { key: 'finhistory', label: 'Finance History', icon: <BookOpen size={14} /> },
      { key: 'kpis', label: 'KPI Library', icon: <BarChart3 size={14} /> },
      { key: 'competitors', label: 'Competitors', icon: <Globe2 size={14} /> },
      { key: 'sources', label: 'Data Sources', icon: <Database size={14} /> },
      { key: 'costs', label: 'Cost Register', icon: <IndianRupee size={14} /> },
    ],
  },
];

export default function App() {
  const [lightMode, setLightMode] = useState(false);
  const [token, setToken] = useState(() => localStorage.getItem('ba2_md_token') || '');
  const [email, setEmail] = useState('md@bharatairlines.in');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [tab, setTab] = useState<TabKey>('overview');
  const [payload, setPayload] = useState<Envelope<unknown> | null>(null);
  const [occ, setOcc] = useState<OccSnapshot | null>(null);
  const [simClock, setSimClock] = useState<{ simTime: string; realWallTime: string; mode: string } | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [lastWorkflowRun, setLastWorkflowRun] = useState<{
    runId: string;
    type: string;
    overallStatus: string;
    steps: Array<{ name: string; agent: string; status: string; message: string }>;
  } | null>(null);
  const [selectedAircraftDetail, setSelectedAircraftDetail] = useState<unknown>(null);
  const [showBoardroom, setShowBoardroom] = useState(false);
  const [zuluNow, setZuluNow] = useState(() => new Date().toISOString().slice(11, 19) + 'Z');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', lightMode ? 'light' : 'dark');
  }, [lightMode]);

  useEffect(() => {
    const id = setInterval(() => setZuluNow(new Date().toISOString().slice(11, 19) + 'Z'), 1000);
    return () => clearInterval(id);
  }, []);

  async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(apiUrl(path), {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers || {}),
      },
    });
    const json = await res.json();
    if (res.status === 401) {
      localStorage.removeItem('ba2_md_token');
      setToken('');
      setPayload(null);
      setLoginError('Your session expired. Please sign in again.');
      throw new Error(json.error || 'Invalid or expired session token.');
    }
    if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
    return json as T;
  }

  async function refreshOccSnapshot() {
    if (!token) return;
    try {
      const [fl, ap, tb, rd, clk] = await Promise.all([
        apiFetch<Envelope<{ flights: OccSnapshot['flights'] }>>('/public/flights/search'),
        apiFetch<Envelope<{ state: { enabled: boolean; totalMlBookings: number; recentAgentLogs: OccSnapshot['recentLogs'] }; pendingCount: number }>>('/autopilot/status'),
        apiFetch<Envelope<{ balanced: boolean; highlights: { cashReceivedBalanceINR: number } }>>('/ledger/trial-balance'),
        apiFetch<Envelope<{ gate: { passed: boolean; blockers: string[] } }>>('/readiness'),
        apiFetch<Envelope<{ simTime: string; realWallTime: string; mode: string }>>('/sim-clock'),
      ]);
      setOcc({
        flights: fl.data.flights,
        pendingInboxCount: ap.data.pendingCount,
        mlBookings: ap.data.state.totalMlBookings,
        autopilotEnabled: ap.data.state.enabled,
        cashINR: tb.data.highlights.cashReceivedBalanceINR,
        balanced: tb.data.balanced,
        gatePassed: rd.data.gate.passed,
        gateBlockers: rd.data.gate.blockers.length,
        recentLogs: ap.data.state.recentAgentLogs.slice(0, 6),
      });
      setSimClock(clk.data);
    } catch {
      // Keep UI responsive if a sub-request hiccups
    }
  }

  async function loadTab(nextTab: TabKey) {
    setTab(nextTab);
    setStatusMsg('');
    if (!token) return;
    const pathMap: Record<TabKey, string> = {
      overview: '/health',
      inbox: '/inbox',
      workflows: '/workflows',
      agents: '/agents',
      fleet: '/fleet/aircraft',
      livemap: '/flights/live',
      occdesks: '/occ/network',
      autopilot: '/autopilot/status',
      flights: '/public/flights/search',
      readiness: '/readiness',
      sms: '/sms/indicators',
      airworthiness: '/airworthiness',
      stations: '/stations',
      traffic: '/traffic-rights',
      ledger: '/ledger/trial-balance',
      loans: '/finance/loans',
      leases: '/finance/leases',
      finhistory: '/finance/history',
      cargo: '/kpis/library',
      kpis: '/kpis/library',
      competitors: '/competitors',
      ai: '/ai-governance',
      sources: '/data-sources',
      costs: '/infrastructure-costs',
    };
    try {
      const [res] = await Promise.all([apiFetch<Envelope<unknown>>(pathMap[nextTab]), refreshOccSnapshot()]);
      setPayload(res);
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  useEffect(() => {
    if (token) {
      void apiFetch('/tick/catch-up', { method: 'POST' }).catch(() => {});
      void loadTab(tab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await fetch(apiUrl('/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      localStorage.setItem('ba2_md_token', data.token);
      setToken(data.token);
    } catch (err) {
      setLoginError((err as Error).message);
    }
  }

  async function advanceClock(unit: 'HOUR' | 'DAY' | 'WEEK' | 'MONTH') {
    try {
      await apiFetch('/sim-clock/advance', { method: 'POST', body: JSON.stringify({ unit, amount: 1 }) });
      setStatusMsg(`Simulation clock advanced +1 ${unit}.`);
      await loadTab(tab);
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  async function approveReadinessItem(p: ReadinessApprovePayload) {
    try {
      await apiFetch(`/readiness/${p.itemCode}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'APPROVED', evidenceFileRef: p.evidenceFileRef, evidenceVerified: true, expiryDate: p.expiryDate, note: p.note }),
      });
      setStatusMsg(`${p.itemCode} verified and approved.`);
      await loadTab('readiness');
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  async function checkDispatch(registration: string) {
    try {
      const res = await apiFetch<Envelope<{ dispatchAllowed: boolean }>>(`/airworthiness/${registration}/check-dispatch`, { method: 'POST' });
      setStatusMsg(res.data.dispatchAllowed ? `${registration}: Dispatch CLEARED.` : `${registration}: BLOCKED.`);
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  async function checkRouteLaunch(routeCode: string) {
    try {
      const res = await apiFetch<Envelope<{ allowed: boolean }>>(`/traffic-rights/${routeCode}/check-launch`, { method: 'POST' });
      setStatusMsg(res.data.allowed ? `${routeCode}: Route launch ALLOWED.` : `${routeCode}: BLOCKED.`);
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  async function decideInbox(inboxCode: string, decision: 'APPROVED' | 'REJECTED') {
    try {
      const res = await apiFetch<
        Envelope<{
          executionResult: string;
          workflowRun?: {
            runId: string;
            type: string;
            overallStatus: string;
            steps: Array<{ name: string; agent: string; status: string; message: string }>;
          } | null;
        }>
      >(`/inbox/${inboxCode}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setStatusMsg(res.data.executionResult);
      if (res.data.workflowRun) setLastWorkflowRun(res.data.workflowRun);
      await loadTab('inbox');
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  async function runAutopilotCycle() {
    try {
      const res = await apiFetch<Envelope<{ cycle: number; mlBookingsCreated: number; proposalsQueued: number }>>('/autopilot/run-cycle', { method: 'POST' });
      setStatusMsg(`AI Cycle #${res.data.cycle}: ${res.data.mlBookingsCreated} ML ticket(s) booked · ${res.data.proposalsQueued} MD proposal(s) queued.`);
      await loadTab(tab);
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  async function openAircraftDetail(reg: string) {
    try {
      const res = await apiFetch<Envelope<unknown>>(`/fleet/aircraft/${reg}`);
      setSelectedAircraftDetail(res.data);
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  async function fetchLiveFlights(): Promise<LiveFlightItem[]> {
    const res = await apiFetch<Envelope<{ flights: LiveFlightItem[] }>>('/flights/live');
    return res.data.flights;
  }

  async function toggleAgentPause(agentKey: string, paused: boolean) {
    try {
      await apiFetch(`/agents/${agentKey}`, { method: 'PATCH', body: JSON.stringify({ paused }) });
      setStatusMsg(`Agent '${agentKey}' ${paused ? 'PAUSED' : 'RESUMED'}.`);
      await loadTab('agents');
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  async function toggleAutopilot(enabled: boolean) {
    try {
      await apiFetch('/autopilot/toggle', { method: 'PATCH', body: JSON.stringify({ enabled }) });
      setStatusMsg(`24/7 AI Autopilot ${enabled ? 'RUNNING' : 'PAUSED'}.`);
      await loadTab('autopilot');
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  async function tryLaunchCommercialOps() {
    try {
      await apiFetch('/readiness/start-commercial-operations', { method: 'POST' });
      setStatusMsg('Commercial operations launch gate passed.');
      await loadTab('readiness');
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  function logout() {
    localStorage.removeItem('ba2_md_token');
    setToken('');
    setPayload(null);
  }

  if (!token) {
    return (
      <div className="login-shell">
        <form onSubmit={handleLogin} className="card" style={{ width: '100%', maxWidth: 420, padding: '28px 26px', borderColor: 'var(--border-strong)' }}>
          <div style={{ textAlign: 'center', marginBottom: 22 }}>
            <div style={{ display: 'inline-grid', placeItems: 'center', width: 64, height: 64, borderRadius: 16, background: 'rgba(10, 46, 42, 0.65)', border: '1px solid rgba(200, 169, 106, 0.4)', marginBottom: 10 }}>
              <span className="brand-hindi" style={{ fontSize: 30, color: 'var(--accent)', lineHeight: 1 }}>भारत</span>
            </div>
            <div className="mono" style={{ letterSpacing: '0.28em', fontSize: 10, color: 'var(--primary)', fontWeight: 700 }}>OPERATIONS CONTROL CENTER</div>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>Sign in with your Managing Director credentials</p>
          </div>
          <label className="mono" style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>MD EMAIL</label>
          <input className="input" style={{ marginTop: 5, marginBottom: 14 }} value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="mono" style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>PASSWORD</label>
          <input className="input" type="password" style={{ marginTop: 5, marginBottom: 16 }} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter password" />
          {loginError && (
            <div style={{ color: 'var(--error)', background: 'var(--error-soft)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 8, padding: '8px 10px', fontSize: 12, marginBottom: 12 }}>
              {loginError}
            </div>
          )}
          <button type="submit" className="btn-primary" style={{ width: '100%', padding: '10px 14px', fontSize: 13 }}>Sign In to OCC</button>
        </form>
      </div>
    );
  }

  const allItems = NAV_GROUPS.flatMap((g) => g.items);
  const currentLabel = allItems.find((i) => i.key === tab)?.label || 'OCC';

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      {showBoardroom && <VoiceBoardroomModal apiFetch={apiFetch} onClose={() => setShowBoardroom(false)} />}

      {/* Grouped OCC Navigation Rail */}
      <aside
        style={{
          width: 244,
          background: 'linear-gradient(180deg, #131B22 0%, var(--surface) 100%)',
          borderRight: '1px solid var(--border)',
          padding: '16px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 8px 14px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(10, 46, 42, 0.85)', border: '1px solid rgba(200, 169, 106, 0.45)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
            <span className="brand-hindi" style={{ fontSize: 20, color: 'var(--accent)', lineHeight: 1 }}>भारत</span>
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', lineHeight: 1.1 }}>Bharat Airlines</div>
            <div className="mono" style={{ fontSize: 9, letterSpacing: '0.2em', color: 'var(--primary)', marginTop: 3 }}>OCC COMMAND 2.0</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto', flex: 1 }}>
          {NAV_GROUPS.map((grp) => (
            <div key={grp.title}>
              <div className="mono" style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.14em', color: 'var(--text-muted)', padding: '0 10px 6px', opacity: 0.78 }}>
                {grp.title}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {grp.items.map((item) => {
                  const active = tab === item.key;
                  return (
                    <button
                      key={item.key}
                      onClick={() => void loadTab(item.key)}
                      className={`nav-btn${active ? ' active' : ''}`}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>{item.icon}{item.label}</span>
                      {item.key === 'inbox' && occ && occ.pendingInboxCount > 0 && (
                        <span className="mono" style={{ fontSize: 10, padding: '1px 6px', borderRadius: 999, background: 'var(--warning)', color: '#0B1014', fontWeight: 800 }}>
                          {occ.pendingInboxCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          <button className="btn-outline" style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }} onClick={() => setLightMode((v) => !v)} title="Toggle Light/Dark">
            {lightMode ? <Moon size={13} /> : <Sun size={13} />} {lightMode ? 'Dark' : 'Light'}
          </button>
          <button className="btn-outline" style={{ padding: '6px 10px', display: 'grid', placeItems: 'center' }} onClick={logout} title="Sign Out">
            <LogOut size={13} />
          </button>
        </div>
      </aside>

      {/* Main Mission-Control Workspace */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Persistent Top Zulu / OCC Status Toolbar */}
        <header className="occ-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <strong style={{ fontSize: 15, whiteSpace: 'nowrap', letterSpacing: '-0.01em' }}>{currentLabel}</strong>
            <span style={{ width: 1, height: 18, background: 'var(--border)' }} />
            <span className="badge mono" style={{ color: 'var(--primary)', borderColor: 'rgba(43,179,163,0.32)', background: 'var(--primary-soft)' }}>UTC {zuluNow}</span>
            {simClock && (
              <span className="badge mono">
                <Clock size={11} /> SIM {new Date(simClock.simTime).toISOString().slice(0, 10)}
              </span>
            )}
            {occ && (
              <span className="badge mono" style={{ color: occ.autopilotEnabled ? 'var(--success)' : 'var(--warning)' }}>
                <span className={`status-dot${occ.autopilotEnabled ? '' : ' paused'}`} />
                AI {occ.autopilotEnabled ? '24/7 LIVE' : 'PAUSED'}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <button className="btn-outline" onClick={() => void advanceClock('DAY')}>+1D</button>
            <button className="btn-outline" onClick={() => void advanceClock('WEEK')}>+1W</button>
            <button className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }} onClick={() => void runAutopilotCycle()}>
              <Play size={11} /> Run AI Cycle
            </button>
            <button className="btn-outline" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }} onClick={() => setShowBoardroom(true)}>
              <Mic size={12} /> Boardroom
            </button>
            {tab === 'readiness' && (
              <button className="btn-primary" onClick={() => void tryLaunchCommercialOps()}>
                Start Commercial Ops
              </button>
            )}
          </div>
        </header>

        <main style={{ flex: 1, padding: '18px 20px', overflowY: 'auto', display: 'grid', gap: 14, alignContent: 'start' }}>
          {statusMsg && (
            <div className="card" style={{ padding: '10px 14px', borderColor: 'rgba(43,179,163,0.45)', background: 'var(--primary-soft)', color: 'var(--text)', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span>{statusMsg}</span>
              <button onClick={() => setStatusMsg('')} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 14 }} aria-label="Dismiss message">×</button>
            </div>
          )}

          {/* Real Multi-Pane OCC Overview */}
          {tab === 'overview' && (
            <div style={{ display: 'grid', gap: 14 }}>
              {/* Dense KPI Strip */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 12 }}>
                <div className="kpi-card" style={{ ['--kpi-color' as string]: 'var(--primary)', cursor: 'pointer' }} onClick={() => void loadTab('livemap')}>
                  <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>ACTIVE FLIGHTS</div>
                  <div className="mono" style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{occ?.flights.length ?? 0}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Open Live Map →</div>
                </div>
                <div className="kpi-card" style={{ ['--kpi-color' as string]: '#38BDF8', cursor: 'pointer' }} onClick={() => void loadTab('agents')}>
                  <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>ML TICKETS BOOKED</div>
                  <div className="mono" style={{ fontSize: 24, fontWeight: 700, marginTop: 4, color: '#38BDF8' }}>{occ?.mlBookings ?? 0}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>7 agents active →</div>
                </div>
                <div className="kpi-card" style={{ ['--kpi-color' as string]: 'var(--success)', cursor: 'pointer' }} onClick={() => void loadTab('ledger')}>
                  <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>CASH (DOUBLE-ENTRY)</div>
                  <div className="mono" style={{ fontSize: 21, fontWeight: 700, marginTop: 4, color: 'var(--success)' }}>
                    ₹{(occ?.cashINR ?? 0).toLocaleString('en-IN')}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Trial balance: {occ?.balanced ? 'Balanced' : 'Check'}</div>
                </div>
                <div className="kpi-card" style={{ ['--kpi-color' as string]: occ?.gatePassed ? 'var(--success)' : 'var(--error)', cursor: 'pointer' }} onClick={() => void loadTab('readiness')}>
                  <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>AOC LAUNCH GATE</div>
                  <div className="mono" style={{ fontSize: 20, fontWeight: 700, marginTop: 4, color: occ?.gatePassed ? 'var(--success)' : 'var(--error)' }}>
                    {occ?.gatePassed ? 'OPEN' : `BLOCKED (${occ?.gateBlockers ?? 8})`}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Review checklist →</div>
                </div>
                <div className="kpi-card" style={{ ['--kpi-color' as string]: 'var(--warning)', cursor: 'pointer' }} onClick={() => void loadTab('inbox')}>
                  <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>PENDING MD INBOX</div>
                  <div className="mono" style={{ fontSize: 24, fontWeight: 700, marginTop: 4, color: 'var(--warning)' }}>{occ?.pendingInboxCount ?? 0}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Review decisions →</div>
                </div>
              </div>

              {/* Tail Assignment Gantt Chart (Heart of NetLine/Ops & Sabre) */}
              <section className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <h2 style={{ fontSize: 14 }}>Tail Assignment Gantt (24H UTC Rotation)</h2>
                  <span className="badge">LIVE DB SYNC</span>
                </div>
                <OccGanttTimeline flights={occ?.flights ?? []} />
              </section>

              {/* Split Pane: Map + Agent Exception Log */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 12 }}>
                <section className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <h2 style={{ fontSize: 14 }}>Global Route Watch Map</h2>
                    <span className="badge">GIS</span>
                  </div>
                  <RouteNetworkMap />
                </section>

                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ fontSize: 14 }}>AI Agent &amp; Exception Feed</h2>
                    <button className="btn-outline" style={{ fontSize: 11, padding: '3px 8px' }} onClick={() => void loadTab('autopilot')}>Open Console</button>
                  </div>
                  {(occ?.recentLogs ?? []).length === 0 ? (
                    <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Click <strong>Run AI Cycle</strong> in the top bar to start agent telemetry.</p>
                  ) : (
                    (occ?.recentLogs ?? []).map((log, i) => (
                      <div key={i} style={{ padding: 9, borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 11 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                          <strong style={{ color: 'var(--primary)' }}>{log.agentName}</strong>
                          <span className="mono" style={{ fontSize: 9, color: 'var(--text-muted)' }}>{log.action}</span>
                        </div>
                        <div style={{ color: 'var(--text-muted)' }}>{log.detail}</div>
                      </div>
                    ))
                  )}
                </section>
              </div>
            </div>
          )}

          {/* Module Tabs */}
          {tab !== 'overview' && (
            <section className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h2 style={{ fontSize: 16 }}>{currentLabel}</h2>
                {payload?.meta?.dataLabel && <span className="badge">{payload.meta.dataLabel}</span>}
              </div>
              {tab === 'inbox' && lastWorkflowRun && (
                <div style={{ marginBottom: 14, padding: 14, borderRadius: 10, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 13 }}>Workflow Checklist · {lastWorkflowRun.runId} ({lastWorkflowRun.type})</strong>
                    <span className="badge">{lastWorkflowRun.overallStatus}</span>
                  </div>
                  <div style={{ display: 'grid', gap: 6 }}>
                    {lastWorkflowRun.steps.map((s) => (
                      <div key={s.name} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border)' }}>
                        <span style={{ fontWeight: 700, minWidth: 74, color: s.status === 'DONE' ? 'var(--success)' : s.status === 'BLOCKED' ? 'var(--warning)' : 'var(--error)' }}>
                          {s.status === 'DONE' ? '✓ DONE' : s.status === 'BLOCKED' ? '⚠ BLOCKED' : `✕ ${s.status}`}
                        </span>
                        <div>
                          <strong style={{ textTransform: 'uppercase', fontSize: 11 }}>{s.name}</strong>{' '}
                          <span style={{ color: 'var(--text-muted)' }}>({s.agent})</span>
                          <div style={{ marginTop: 2 }}>{s.message}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {tab === 'fleet' && (
                selectedAircraftDetail ? (
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  <AircraftDetail data={selectedAircraftDetail as any} onBack={() => setSelectedAircraftDetail(null)} />
                ) : (
                  <FleetBoard
                    aircraft={((payload?.data as { aircraft?: FleetAircraftCard[] } | undefined)?.aircraft) ?? []}
                    onSelect={(reg) => void openAircraftDetail(reg)}
                  />
                )
              )}
              {tab === 'livemap' && <LiveMap onRefresh={fetchLiveFlights} />}
              {tab === 'occdesks' && <OccDesksView apiFetch={apiFetch} />}
              {tab === 'loans' && (
                <LoansPage
                  loans={Array.isArray(payload?.data) ? payload.data : []}
                  apiFetch={apiFetch}
                  onRefresh={() => loadTab('loans')}
                  onMessage={(m) => setStatusMsg(m)}
                />
              )}
              {tab === 'leases' && (
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                <LeasesPage data={(payload?.data as any) ?? {}} />
              )}
              {tab === 'finhistory' && (
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                <FinanceHistoryPage token={token} data={(payload?.data as any) ?? {}} />
              )}
              {tab === 'flights' && <PublishFlightPanel apiFetch={apiFetch} onDone={(m) => { setStatusMsg(m); void loadTab('flights'); }} />}
              {tab !== 'fleet' && tab !== 'livemap' && tab !== 'occdesks' && tab !== 'loans' && tab !== 'leases' && tab !== 'finhistory' && (
                <>
              {tab === 'sms' && <HazardReportPanel apiFetch={apiFetch} onDone={(m) => { setStatusMsg(m); void loadTab('sms'); }} />}
              {tab === 'airworthiness' && <LogDefectPanel apiFetch={apiFetch} onDone={(m) => { setStatusMsg(m); void loadTab('airworthiness'); }} />}
              {tab === 'ledger' && <JournalEntryPanel apiFetch={apiFetch} onDone={(m) => { setStatusMsg(m); void loadTab('ledger'); }} />}
              {tab === 'cargo' && <CargoBookingPanel apiFetch={apiFetch} onDone={(m) => setStatusMsg(m)} />}
              {tab === 'ai' && <AiGovernanceTestPanel apiFetch={apiFetch} onDone={(m) => setStatusMsg(m)} />}
              <ModuleView
                tab={tab}
                data={payload?.data}
                onApproveReadiness={approveReadinessItem}
                onCheckDispatch={checkDispatch}
                onCheckRouteLaunch={checkRouteLaunch}
                onDecideInbox={decideInbox}
                onToggleAutopilot={toggleAutopilot}
                onToggleAgent={toggleAgentPause}
              />
                </>
              )}
              <details style={{ marginTop: 14 }}>
                <summary style={{ cursor: 'pointer', fontSize: 11, color: 'var(--text-muted)' }}>Raw API payload</summary>
                <pre className="mono" style={{ margin: '8px 0 0', padding: 12, borderRadius: 6, background: 'var(--bg)', overflowX: 'auto', fontSize: 11, maxHeight: 320 }}>
                  {payload ? JSON.stringify(payload, null, 2) : 'Loading...'}
                </pre>
              </details>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
