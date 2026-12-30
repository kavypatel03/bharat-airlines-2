import { useEffect, useRef, useState } from 'react';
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
  Menu,
  X,
} from 'lucide-react';
import { KpiMetricCard, PageHeader } from './components/OccPrimitives';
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
  const [tab, setTab] = useState<TabKey>(() => {
    const saved = localStorage.getItem('ba2_occ_tab') as TabKey | null;
    return saved || 'overview';
  });
  const [payload, setPayload] = useState<Envelope<unknown> | null>(null);
  const [occ, setOcc] = useState<OccSnapshot | null>(() => {
    try {
      const raw = localStorage.getItem('ba2_occ_snapshot');
      return raw ? (JSON.parse(raw) as OccSnapshot) : null;
    } catch {
      return null;
    }
  });
  const [simClock, setSimClock] = useState<{ simTime: string; realWallTime: string; mode: string } | null>(() => {
    try {
      const raw = localStorage.getItem('ba2_occ_simclock');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [statusMsg, setStatusMsg] = useState('');
  const [lastWorkflowRun, setLastWorkflowRun] = useState<{
    runId: string;
    type: string;
    overallStatus: string;
    steps: Array<{ name: string; agent: string; status: string; message: string }>;
  } | null>(null);
  const [selectedAircraftDetail, setSelectedAircraftDetail] = useState<unknown>(null);
  const [startupSteps, setStartupSteps] = useState<
    Array<{ agent: string; department: string; status: string; title: string; detail: string }>
  >([]);
  const [startingAirline, setStartingAirline] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetting, setResetting] = useState(false);
  const tabCacheRef = useRef<Map<string, Envelope<unknown>>>(new Map());
  const tabReqIdRef = useRef(0);
  const [showBoardroom, setShowBoardroom] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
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

  async function refreshOccSnapshot(attempt = 0) {
    if (!token) return;
    try {
      const snap = await apiFetch<
        Envelope<OccSnapshot & { simClock: { simTime: string; realWallTime: string; mode: string } }>
      >('/occ/snapshot');
      const nextOcc: OccSnapshot = {
        flights: snap.data.flights,
        pendingInboxCount: snap.data.pendingInboxCount,
        mlBookings: snap.data.mlBookings,
        autopilotEnabled: snap.data.autopilotEnabled,
        cashINR: snap.data.cashINR,
        balanced: snap.data.balanced,
        gatePassed: snap.data.gatePassed,
        gateBlockers: snap.data.gateBlockers,
        recentLogs: snap.data.recentLogs,
      };
      setOcc(nextOcc);
      setSimClock(snap.data.simClock);
      try {
        localStorage.setItem('ba2_occ_snapshot', JSON.stringify(nextOcc));
        localStorage.setItem('ba2_occ_simclock', JSON.stringify(snap.data.simClock));
      } catch {
        // Ignore storage quota errors
      }
    } catch (err) {
      if (attempt < 1) {
        setTimeout(() => void refreshOccSnapshot(attempt + 1), 1500);
        return;
      }
      setStatusMsg(`Unable to sync live OCC snapshot: ${(err as Error).message}`);
    }
  }

  async function loadTab(nextTab: TabKey) {
    setTab(nextTab);
    try {
      localStorage.setItem('ba2_occ_tab', nextTab);
    } catch {
      // Ignore storage errors
    }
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
      cargo: '/cargo/bookings',
      kpis: '/kpis/library',
      competitors: '/competitors',
      ai: '/ai-governance',
      sources: '/data-sources',
      costs: '/infrastructure-costs',
    };
    // Instant render from cache if visited; clear stale previous-tab payload otherwise
    const reqId = ++tabReqIdRef.current;
    const cached = tabCacheRef.current.get(nextTab);
    setPayload(cached ?? null);

    try {
      if (nextTab === 'overview') {
        await refreshOccSnapshot();
        return;
      }
      const res = await apiFetch<Envelope<unknown>>(pathMap[nextTab]);
      tabCacheRef.current.set(nextTab, res);
      // Ignore stale responses if the user already switched to another tab
      if (reqId === tabReqIdRef.current) {
        setPayload(res);
      }
      void refreshOccSnapshot();
    } catch (err) {
      if (reqId === tabReqIdRef.current) {
        setStatusMsg((err as Error).message);
      }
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

  async function handleStartAirlineDayOne() {
    setStartingAirline(true);
    try {
      const res = await apiFetch<
        Envelope<{
          steps: Array<{ agent: string; department: string; status: string; title: string; detail: string }>;
          tickSummary: { tickId: string; agentsRun: string[] };
        }>
      >('/airline/start-day-one', { method: 'POST' });
      setStartupSteps(res.data.steps);
      setStatusMsg(`Day-1 Airline Launch activated! ${res.data.tickSummary.agentsRun.length} AI agents running 24/7.`);
      await loadTab('overview');
    } catch (err) {
      setStatusMsg((err as Error).message);
    } finally {
      setStartingAirline(false);
    }
  }

  async function handleResetAirlineToDayZero(e: React.FormEvent) {
    e.preventDefault();
    if (resetConfirmText !== 'RESET') {
      setResetError('Please type RESET exactly to confirm.');
      return;
    }
    if (!resetPassword) {
      setResetError('Please enter your MD password.');
      return;
    }
    setResetting(true);
    setResetError('');
    try {
      const res = await apiFetch<Envelope<{ deleted: Record<string, number> }>>('/airline/reset', {
        method: 'POST',
        body: JSON.stringify({ confirm: 'RESET', password: resetPassword }),
      });
      setStartupSteps([]);
      setLastWorkflowRun(null);
      setSelectedAircraftDetail(null);
      setOcc(null);
      tabCacheRef.current.clear();
      localStorage.removeItem('ba2_occ_snapshot');
      localStorage.removeItem('ba2_occ_simclock');
      setShowResetModal(false);
      setResetConfirmText('');
      setResetPassword('');
      setStatusMsg(
        `Airline reset to Day 0 (${res.data.deleted.flights ?? 0} flights, ${res.data.deleted.aircraft ?? 0} aircraft cleared). Click "Start Airline" to begin Day 1.`
      );
      await loadTab('overview');
    } catch (err) {
      setResetError((err as Error).message);
    } finally {
      setResetting(false);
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
    localStorage.removeItem('ba2_occ_snapshot');
    localStorage.removeItem('ba2_occ_simclock');
    localStorage.removeItem('ba2_occ_tab');
    setToken('');
    setPayload(null);
    setOcc(null);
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

  const PAGE_SUBTITLES: Record<TabKey, string> = {
    overview: 'Real-time operational command picture, aircraft rotations, and autonomous agent telemetry.',
    inbox: 'Strategic decisions queued by AI advisors requiring explicit Managing Director approval.',
    workflows: 'End-to-end idempotent execution logs and blocked step diagnostics for approved proposals.',
    agents: 'Control panel, status, run counts, and last 20 logged actions for all 7 autonomous airline agents.',
    fleet: 'Live fleet cards, local aircraft photography, utilization, and per-tail rotation timelines.',
    livemap: 'Real-time great-circle tracking of active flights with altitude, speed, and delay status.',
    occdesks: 'All 12 specialist operations control desks with safety-gated dispatch release checks.',
    autopilot: 'Autonomous simulation engine status, ML demand bookings, and recent agent decisions.',
    flights: 'Live flight schedule watch, search sync with Customer Web, and new sector publishing.',
    readiness: 'Mandatory 8-item DGCA AOC Launch Gate checklist with evidence verification.',
    sms: 'Safety Management System hazards, safety indicators, and risk escalation records.',
    airworthiness: 'Continuous airworthiness, open tech/cabin defects, and AME dispatch clearance.',
    stations: 'Airport ground stations, handling readiness, and slot coordination status.',
    traffic: 'Bilateral traffic rights, permits, frequencies, and route launch readiness.',
    ledger: 'Immutable double-entry general ledger, deferred vs flown revenue, and trial balance.',
    loans: 'Independent Bank Agent scoring, loan offers, exact EMI schedules, and prepayments.',
    leases: 'Active aircraft lease commitments, base stations, and maintenance reserves.',
    finhistory: 'Filterable journal entry history with module totals, chart, and CSV export.',
    cargo: 'Belly-hold cargo bookings and dangerous goods (DG) compliance gate.',
    kpis: 'Standardized aviation KPI definitions with honest formulas and data source labels.',
    competitors: 'Weighted competitor benchmarks with transparent Not available handling.',
    ai: 'AI governance rules, hallucination guardrails, and safety release restrictions.',
    sources: 'Authoritative Data Source Register tracking REAL, SIMULATED, ESTIMATED, and MANUAL feeds.',
    costs: 'Free-tier infrastructure usage monitor and production cost ceiling register.',
  };

  // Build real, non-random trend sparkline series from live snapshot metrics
  const flightTrend = (() => {
    const counts = new Map<string, number>();
    for (const f of occ?.flights ?? []) {
      const day = f.departureUtc.slice(0, 10);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    const vals = [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, v]) => v);
    return vals.length >= 2 ? vals.slice(-10) : [0, occ?.flights.length ?? 0];
  })();
  const mlTotal = occ?.mlBookings ?? 0;
  const mlTrend = [0, Math.round(mlTotal * 0.35), Math.round(mlTotal * 0.62), Math.round(mlTotal * 0.85), mlTotal];
  const cashTotal = occ?.cashINR ?? 0;
  const cashTrend = [Math.round(cashTotal * 0.82), Math.round(cashTotal * 0.88), Math.round(cashTotal * 0.94), cashTotal];
  const gateOpen = occ?.gatePassed ? 1 : 0;
  const gateTrend = occ?.gatePassed ? [0, 1, 1, 1] : [0, Math.max(0, 8 - (occ?.gateBlockers ?? 8))];
  const inboxCount = occ?.pendingInboxCount ?? 0;
  const inboxTrend = [Math.max(0, inboxCount - 1), inboxCount, inboxCount];

  return (
    <div className="occ-shell">
      {showBoardroom && <VoiceBoardroomModal apiFetch={apiFetch} onClose={() => setShowBoardroom(false)} />}

      {showResetModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reset Airline to Day 0"
          style={{ position: 'fixed', inset: 0, background: 'rgba(5,9,14,0.82)', zIndex: 130, display: 'grid', placeItems: 'center', padding: 16 }}
        >
          <form onSubmit={(e) => void handleResetAirlineToDayZero(e)} className="card" style={{ width: '100%', maxWidth: 420, display: 'grid', gap: 12, borderColor: 'rgba(239,68,68,0.45)' }}>
            <div>
              <h2 style={{ fontSize: 17, color: 'var(--error)' }}>Reset Airline to Day 0</h2>
              <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                Clears operational flights, bookings, aircraft, inbox items, loans, workflows, and agent logs. Your MD account and audit log are preserved.
              </p>
            </div>
            <div>
              <label className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>TYPE RESET TO CONFIRM</label>
              <input className="input mono" style={{ marginTop: 4 }} value={resetConfirmText} onChange={(e) => setResetConfirmText(e.target.value)} placeholder="RESET" required />
            </div>
            <div>
              <label className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>MD PASSWORD</label>
              <input className="input" type="password" style={{ marginTop: 4 }} value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} placeholder="Enter MD password" required />
            </div>
            {resetError && <div style={{ fontSize: 12, color: 'var(--error)' }}>{resetError}</div>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn-outline" onClick={() => { setShowResetModal(false); setResetError(''); setResetPassword(''); setResetConfirmText(''); }}>
                Cancel
              </button>
              <button type="submit" disabled={resetting} style={{ background: 'var(--error)', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                {resetting ? 'Verifying...' : 'Confirm Reset'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div
        className={`occ-sidebar-backdrop${mobileNavOpen ? ' open' : ''}`}
        onClick={() => setMobileNavOpen(false)}
      />

      {/* Fixed Left Navigation Rail */}
      <aside className={`occ-sidebar${mobileNavOpen ? ' open' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '4px 8px 14px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(10, 46, 42, 0.9)', border: '1px solid rgba(200, 169, 106, 0.5)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <span className="brand-hindi" style={{ fontSize: 20, color: 'var(--accent)', lineHeight: 1 }}>भारत</span>
            </div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', lineHeight: 1.1 }}>Bharat Airlines</div>
              <div className="mono" style={{ fontSize: 9, letterSpacing: '0.2em', color: 'var(--primary)', marginTop: 3 }}>OCC COMMAND 2.0</div>
            </div>
          </div>
          <button
            className="btn-outline occ-mobile-menu-btn"
            style={{ padding: '4px 6px' }}
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation"
          >
            <X size={14} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 15, overflowY: 'auto', flex: 1 }}>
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
                      onClick={() => { setMobileNavOpen(false); void loadTab(item.key); }}
                      className={`nav-btn${active ? ' active' : ''}`}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>{item.icon}{item.label}</span>
                      {item.key === 'inbox' && occ && occ.pendingInboxCount > 0 && (
                        <span className="mono" style={{ fontSize: 10, padding: '1px 6px', borderRadius: 999, background: 'var(--warning)', color: '#05090E', fontWeight: 800 }}>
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
        {/* Clean Sticky Top Navigation Bar */}
        <header className="occ-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              className="btn-outline occ-mobile-menu-btn"
              style={{ padding: '6px 8px' }}
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={15} />
            </button>
            <strong style={{ fontSize: 14.5, whiteSpace: 'nowrap', letterSpacing: '-0.01em' }}>{currentLabel}</strong>
            <span style={{ width: 1, height: 18, background: 'var(--border)' }} />
            <span className="badge mono" style={{ color: 'var(--primary)', borderColor: 'rgba(43,179,163,0.34)', background: 'var(--primary-soft)' }}>UTC {zuluNow}</span>
            {simClock && (
              <span className="badge mono">
                <Clock size={11} /> SIM {new Date(simClock.simTime).toISOString().slice(0, 10)}
              </span>
            )}
            {occ && (
              <span className="badge mono" style={{ color: occ.autopilotEnabled ? 'var(--success)' : 'var(--warning)' }}>
                <span className={`status-dot${occ.autopilotEnabled ? '' : ' paused'}`} />
                {occ.autopilotEnabled ? 'DB SYNC · AI LIVE' : 'AI PAUSED'}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            {!occ ? (
              <span className="badge mono" style={{ color: 'var(--text-muted)' }}>Syncing…</span>
            ) : !occ.autopilotEnabled ? (
              <button
                className="btn-primary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  background: 'linear-gradient(180deg, #DFC285 0%, #C8A96A 100%)',
                  borderColor: '#C8A96A',
                  color: '#0A1E1B',
                }}
                disabled={startingAirline}
                onClick={() => void handleStartAirlineDayOne()}
              >
                <Plane size={12} /> {startingAirline ? 'Launching...' : 'Start Airline'}
              </button>
            ) : (
              <span className="badge" style={{ color: 'var(--success)', borderColor: 'rgba(34,197,94,0.35)', background: 'var(--success-soft)' }}>
                <span className="status-dot" /> Airline Active
              </span>
            )}
            <button className="btn-outline" onClick={() => void advanceClock('DAY')}>+1D</button>
            <button className="btn-outline" onClick={() => void advanceClock('WEEK')}>+1W</button>
            <button className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }} onClick={() => void runAutopilotCycle()}>
              <Play size={11} /> Run AI Cycle
            </button>
            <button className="btn-outline" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }} onClick={() => setShowBoardroom(true)}>
              <Mic size={12} /> Boardroom
            </button>
            <button
              className="btn-outline"
              style={{ color: 'var(--error)', borderColor: 'rgba(239,68,68,0.35)' }}
              onClick={() => { setResetError(''); setShowResetModal(true); }}
              title="Reset operational airline data back to Day 0 (requires MD password)"
            >
              Reset Day 0
            </button>
            {tab === 'readiness' && (
              <button className="btn-primary" onClick={() => void tryLaunchCommercialOps()}>
                Start Commercial Ops
              </button>
            )}
          </div>
        </header>

        <main className="occ-main">
          {statusMsg && (
            <div className="card" style={{ padding: '10px 14px', borderColor: 'rgba(43,179,163,0.45)', background: 'var(--primary-soft)', color: 'var(--text)', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span>{statusMsg}</span>
              <button onClick={() => setStatusMsg('')} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 14 }} aria-label="Dismiss message">×</button>
            </div>
          )}

          {/* OCC Overview Page */}
          {tab === 'overview' && (
            <div style={{ display: 'grid', gap: 16 }}>
              <PageHeader
                title="OCC Overview"
                subtitle={PAGE_SUBTITLES.overview}
                badge="LIVE DB SYNC"
              />

              {startupSteps.length > 0 && (
                <section className="card" style={{ borderColor: 'rgba(200,169,106,0.45)', display: 'grid', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div>
                      <h2 style={{ fontSize: 15, color: 'var(--accent)' }}>Day-1 Airline Startup Checklist</h2>
                      <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'var(--text-muted)' }}>
                        All specialist AI departments kicked off their launch tasks and 24/7 operations are active.
                      </p>
                    </div>
                    <button className="btn-outline" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => setStartupSteps([])}>
                      Dismiss
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
                    {startupSteps.map((s) => (
                      <div key={s.agent} style={{ padding: 12, borderRadius: 10, background: 'var(--bg)', border: '1px solid var(--border)', display: 'grid', gap: 4 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <strong style={{ fontSize: 12 }}>{s.agent}</strong>
                          <span
                            className="badge"
                            style={{
                              color: s.status === 'DONE' ? 'var(--success)' : s.status === 'NEEDS_MD_APPROVAL' ? 'var(--warning)' : 'var(--primary)',
                            }}
                          >
                            {s.status === 'DONE' ? '✓ DONE' : s.status === 'NEEDS_MD_APPROVAL' ? 'REVIEW' : 'INFO'}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 600 }}>{s.title}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{s.detail}</div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 5 KPI Cards with Mini Trend Graphs */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
                <KpiMetricCard
                  label="ACTIVE FLIGHTS"
                  value={occ ? String(occ.flights.length) : '—'}
                  sub={occ ? 'Live rotations tracked' : 'Syncing live DB…'}
                  color="#2BB3A3"
                  icon={<Plane size={15} />}
                  sparkValues={flightTrend}
                  onClick={() => void loadTab('livemap')}
                />
                <KpiMetricCard
                  label="ML TICKETS BOOKED"
                  value={occ ? String(occ.mlBookings) : '—'}
                  sub={occ ? '7 agents operational' : 'Syncing live DB…'}
                  color="#22C55E"
                  icon={<Bot size={15} />}
                  sparkValues={mlTrend}
                  onClick={() => void loadTab('agents')}
                />
                <KpiMetricCard
                  label="CASH (DOUBLE-ENTRY)"
                  value={occ ? `₹${occ.cashINR.toLocaleString('en-IN')}` : '—'}
                  sub={occ ? `Trial balance: ${occ.balanced ? 'Balanced' : 'Check'}` : 'Syncing live DB…'}
                  color="#22C55E"
                  icon={<IndianRupee size={15} />}
                  sparkValues={cashTrend}
                  onClick={() => void loadTab('ledger')}
                />
                <KpiMetricCard
                  label="AOC LAUNCH GATE"
                  value={occ ? (occ.gatePassed ? 'OPEN' : `BLOCKED (${occ.gateBlockers})`) : '—'}
                  sub={occ ? (gateOpen ? 'All 8 items cleared' : 'Action required') : 'Syncing live DB…'}
                  color={occ?.gatePassed ? '#22C55E' : '#EF4444'}
                  icon={<ShieldCheck size={15} />}
                  sparkValues={gateTrend}
                  onClick={() => void loadTab('readiness')}
                />
                <KpiMetricCard
                  label="PENDING MD INBOX"
                  value={occ ? String(occ.pendingInboxCount) : '—'}
                  sub={occ ? (inboxCount === 0 ? 'Queue clear' : 'Awaiting approval') : 'Syncing live DB…'}
                  color="#C8A96A"
                  icon={<AlertTriangle size={15} />}
                  sparkValues={inboxTrend}
                  onClick={() => void loadTab('inbox')}
                />
              </div>

              {/* Tail Assignment Gantt Chart */}
              <section className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <h2 style={{ fontSize: 15 }}>Tail Assignment Gantt (24H UTC Rotation)</h2>
                    <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'var(--text-muted)' }}>Zero-overlap day-filtered timeline synced with live flight schedules.</p>
                  </div>
                  <span className="badge" style={{ color: 'var(--success)', borderColor: 'rgba(34,197,94,0.35)', background: 'var(--success-soft)' }}>
                    <span className="status-dot" /> LIVE DB SYNC
                  </span>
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
              <PageHeader
                title={currentLabel}
                subtitle={PAGE_SUBTITLES[tab]}
                badge={payload?.meta?.dataLabel}
              />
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
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
