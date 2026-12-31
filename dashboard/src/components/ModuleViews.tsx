import React from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { RouteNetworkMap } from './RouteNetworkMap';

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

function fmtINR(v: number | undefined): string {
  if (typeof v !== 'number') return '—';
  return '₹' + v.toLocaleString('en-IN');
}

function Pill({ text, tone = 'gold' }: { text: string; tone?: 'green' | 'red' | 'amber' | 'gold' }) {
  const colorMap = {
    green: { bg: 'rgba(45,106,79,0.14)', border: '#2D6A4F', fg: 'var(--success)' },
    red: { bg: 'rgba(143,36,56,0.14)', border: '#8F2438', fg: 'var(--error)' },
    amber: { bg: 'rgba(156,107,25,0.14)', border: '#9C6B19', fg: 'var(--warning)' },
    gold: { bg: 'rgba(201,162,75,0.14)', border: '#C9A24B', fg: 'var(--text)' },
  }[tone];
  return (
    <span
      style={{
        display: 'inline-block',
        fontSize: 11,
        fontWeight: 700,
        padding: '2px 8px',
        borderRadius: 999,
        background: colorMap.bg,
        border: `1px solid ${colorMap.border}`,
        color: colorMap.fg,
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </span>
  );
}

const tableStyle: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 13,
};
const thStyle: React.CSSProperties = {
  textAlign: 'left',
  padding: '10px 8px',
  borderBottom: '2px solid var(--border)',
  color: 'var(--text-muted)',
  fontSize: 11,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
};
const tdStyle: React.CSSProperties = {
  padding: '10px 8px',
  borderBottom: '1px solid var(--border)',
  verticalAlign: 'top',
};

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)' }}>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

export interface ReadinessApprovePayload {
  itemCode: string;
  evidenceFileRef: string;
  expiryDate: string;
  note: string;
}

export function ModuleView({
  tab,
  data,
  onApproveReadiness,
  onCheckDispatch,
  onCheckRouteLaunch,
  onDecideInbox,
  onToggleAutopilot,
  onToggleAgent,
}: {
  tab: TabKey;
  data: unknown;
  onApproveReadiness?: (payload: ReadinessApprovePayload) => Promise<void>;
  onCheckDispatch?: (registration: string) => Promise<void>;
  onCheckRouteLaunch?: (routeCode: string) => Promise<void>;
  onDecideInbox?: (inboxCode: string, decision: 'APPROVED' | 'REJECTED') => Promise<void>;
  onToggleAutopilot?: (enabled: boolean) => Promise<void>;
  onToggleAgent?: (agentKey: string, paused: boolean) => Promise<void>;
}) {
  const [editingCode, setEditingCode] = React.useState<string | null>(null);
  const [evidenceRef, setEvidenceRef] = React.useState('');
  const [expiryDate, setExpiryDate] = React.useState(() => {
    const d = new Date(Date.now() + 365 * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const [note, setNote] = React.useState('Reviewed evidence document and approved for launch planning.');
  const [submitting, setSubmitting] = React.useState(false);

  if (!data) return <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading module data...</p>;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = data as any;

  if (tab === 'agents' && Array.isArray(d)) {
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 12 }}>
        {d.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No agents initialized yet.</p>
        ) : (
          d.map((agent: any) => (
            <div key={agent.agentKey} style={{ padding: 14, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <strong style={{ fontSize: 13 }}>{agent.name}</strong>
                <Pill text={agent.paused ? 'PAUSED' : 'ACTIVE'} tone={agent.paused ? 'amber' : 'green'} />
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '0 0 8px' }}>{agent.role}</p>
              <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, flexWrap: 'wrap' }}>
                <span>Runs: <strong>{agent.runCount ?? 0}</strong></span>
                <span>Last run: <strong>{agent.lastRunAt ? new Date(agent.lastRunAt).toLocaleTimeString() : 'Never'}</strong></span>
              </div>
              {agent.lastError && (
                <div style={{ fontSize: 11, color: 'var(--error)', marginBottom: 8 }}>Error: {agent.lastError}</div>
              )}
              {onToggleAgent && (
                <button
                  className="btn-outline"
                  style={{ padding: '4px 10px', fontSize: 11, marginBottom: 10 }}
                  onClick={() => void onToggleAgent(agent.agentKey, !agent.paused)}
                >
                  {agent.paused ? 'Resume Agent' : 'Pause Agent'}
                </button>
              )}
              <div style={{ display: 'grid', gap: 4, maxHeight: 190, overflowY: 'auto' }}>
                {(agent.recentActions ?? []).length === 0 ? (
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>No actions logged yet.</div>
                ) : (
                  (agent.recentActions ?? []).map((log: any, idx: number) => (
                    <div key={log._id || idx} style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 11 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                        <strong>{log.action}</strong>
                        <span style={{ color: log.status === 'ERROR' ? 'var(--error)' : log.status === 'WARNING' ? 'var(--warning)' : 'var(--text-muted)' }}>
                          {log.status}
                        </span>
                      </div>
                      <div style={{ color: 'var(--text-muted)', marginTop: 1 }}>{log.reason}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))
        )}
      </div>
    );
  }

  if (tab === 'workflows' && Array.isArray(d)) {
    return (
      <div style={{ display: 'grid', gap: 12 }}>
        {d.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No workflow runs recorded yet. Approve an item in the Decision Inbox to trigger a cascade.</p>
        ) : (
          d.map((run: any) => (
            <div key={run.runId} style={{ padding: 16, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                <div>
                  <strong>{run.runId}</strong>{' '}
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>· {run.type} · Trigger {run.trigger}</span>
                </div>
                <Pill
                  text={run.overallStatus}
                  tone={
                    run.overallStatus === 'COMPLETED'
                      ? 'green'
                      : run.overallStatus === 'COMPLETED_WITH_BLOCKERS'
                        ? 'amber'
                        : run.overallStatus === 'FAILED'
                          ? 'red'
                          : 'gold'
                  }
                />
              </div>
              {run.routeIdeaCode && (
                <div style={{ fontSize: 12, color: 'var(--warning)', marginBottom: 8 }}>
                  Route kept as IDEA: <strong>{run.routeIdeaCode}</strong> (awaiting READY aircraft)
                </div>
              )}
              <div style={{ display: 'grid', gap: 6 }}>
                {(run.steps ?? []).map((step: any) => (
                  <div key={step.name} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', fontSize: 12 }}>
                    <Pill
                      text={step.status === 'DONE' ? '✓ DONE' : step.status === 'BLOCKED' ? '⚠ BLOCKED' : step.status}
                      tone={step.status === 'DONE' ? 'green' : step.status === 'BLOCKED' ? 'amber' : 'red'}
                    />
                    <div>
                      <strong style={{ textTransform: 'uppercase', fontSize: 11 }}>{step.name}</strong>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>({step.agent})</span>
                      <div style={{ marginTop: 2 }}>{step.message}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    );
  }

  if (tab === 'inbox' && Array.isArray(d)) {
    return (
      <div style={{ display: 'grid', gap: 12 }}>
        {d.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Inbox is clear. Click "Run AI Cycle" in the header to have AI advisors scan fleet, routes &amp; demand.</p>
        ) : (
          d.map((item: any) => (
            <div key={item.inboxCode} style={{ padding: 16, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <strong>{item.title}</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <Pill text={item.department} />
                  <Pill text={item.status} tone={item.status === 'APPROVED' ? 'green' : item.status === 'REJECTED' ? 'red' : 'amber'} />
                </div>
              </div>
              <p style={{ fontSize: 13, margin: '6px 0' }}>{item.summary}</p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '0 0 8px' }}>
                Raised by {item.raisedByAgent} · Recommendation: {item.recommendation}
              </p>
              <div style={{ fontSize: 12, display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 10 }}>
                <span>Best: <strong>{fmtINR(item.bestCaseINR)}</strong></span>
                <span>Expected: <strong>{fmtINR(item.expectedCaseINR)}</strong></span>
                <span>Worst: <strong>{fmtINR(item.worstCaseINR)}</strong></span>
              </div>
              {item.status === 'PENDING' && onDecideInbox && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-primary" style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => void onDecideInbox(item.inboxCode, 'APPROVED')}>
                    Approve &amp; Execute
                  </button>
                  <button className="btn-outline" style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => void onDecideInbox(item.inboxCode, 'REJECTED')}>
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    );
  }

  if (tab === 'autopilot' && d.state) {
    const s = d.state;
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          <StatCard label="Autopilot Status" value={s.enabled ? 'RUNNING 24/7' : 'PAUSED'} />
          <StatCard label="Sim Cycles Run" value={String(s.cycleCount)} />
          <StatCard label="ML Tickets Booked" value={String(s.totalMlBookings)} />
          <StatCard label="Pending MD Decisions" value={String(d.pendingCount ?? 0)} />
        </div>
        {onToggleAutopilot && (
          <div>
            <button className="btn-outline" onClick={() => void onToggleAutopilot(!s.enabled)}>
              {s.enabled ? 'Pause 24/7 Autopilot' : 'Resume 24/7 Autopilot'}
            </button>
          </div>
        )}
        <div style={{ display: 'grid', gap: 8 }}>
          {(s.recentAgentLogs || []).map((log: any, idx: number) => (
            <div key={idx} style={{ padding: 10, borderRadius: 10, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 12, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span><strong>{log.agentName}</strong> · {log.action}: {log.detail}</span>
              <Pill text={log.dataLabel || 'SIMULATED'} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (tab === 'flights' && Array.isArray(d.flights)) {
    const fmtUtc = (iso: string) => {
      if (!iso) return '—';
      const dt = new Date(iso);
      return Number.isNaN(dt.getTime()) ? '—' : `${dt.toISOString().slice(0, 10)} · ${dt.toISOString().slice(11, 16)}Z`;
    };
    const fmtIst = (iso: string) => {
      if (!iso) return '';
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return '';
      return dt.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }) + ' IST';
    };

    const scheduleRows = d.flights.filter((f: any) => f && f.departureUtc && f.arrivalUtc);
    const hasMissingFields = d.flights.length > 0 && scheduleRows.length === 0;

    return (
      <div style={{ display: 'grid', gap: 10 }}>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span>Showing <strong>{scheduleRows.length}</strong> live/upcoming scheduled flight(s) (next 90 days)</span>
          <span>Times shown in both <strong>UTC</strong> and <strong>IST</strong></span>
        </div>
        {hasMissingFields ? (
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Refreshing flight schedule timings from database…</p>
        ) : scheduleRows.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No flights scheduled yet. Click <strong>Start Airline</strong> or approve a fleet/route proposal in the Decision Inbox.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Flight</th>
                  <th style={thStyle}>Route</th>
                  <th style={thStyle}>Departure (UTC / IST)</th>
                  <th style={thStyle}>Arrival (UTC / IST)</th>
                  <th style={thStyle}>Aircraft</th>
                  <th style={thStyle}>Seats Left</th>
                  <th style={thStyle}>Cabin Fares (incl. GST)</th>
                  <th style={thStyle}>Status</th>
                </tr>
              </thead>
              <tbody>
                {scheduleRows.map((f: any) => {
                  const buckets = Array.isArray(f.fareBuckets) ? f.fareBuckets : [];
                  const ecoBucket = buckets.filter((b: any) => b.cabin === 'ECONOMY' && b.fareINR > 0);
                  const peBucket = buckets.filter((b: any) => b.cabin === 'PREMIUM_ECONOMY' && b.fareINR > 0);
                  const bizBucket = buckets.filter((b: any) => b.cabin === 'BUSINESS' && b.fareINR > 0);
                  const ecoBase =
                    ecoBucket.length > 0
                      ? Math.min(...ecoBucket.map((b: any) => Number(b.fareINR)))
                      : typeof f.cabinFares?.ECONOMY?.baseFareINR === 'number'
                        ? f.cabinFares.ECONOMY.baseFareINR
                        : typeof f.baseFareINR === 'number'
                          ? f.baseFareINR
                          : undefined;
                  const ecoGstPct = Number(f.gstRatePct ?? 5);
                  const peBase =
                    peBucket.length > 0
                      ? Math.min(...peBucket.map((b: any) => Number(b.fareINR)))
                      : typeof f.cabinFares?.PREMIUM_ECONOMY?.baseFareINR === 'number'
                        ? f.cabinFares.PREMIUM_ECONOMY.baseFareINR
                        : ecoBase !== undefined
                          ? Math.round(ecoBase * 1.95)
                          : undefined;
                  const bizBase =
                    bizBucket.length > 0
                      ? Math.min(...bizBucket.map((b: any) => Number(b.fareINR)))
                      : typeof f.cabinFares?.BUSINESS?.baseFareINR === 'number'
                        ? f.cabinFares.BUSINESS.baseFareINR
                        : ecoBase !== undefined
                          ? Math.round(ecoBase * 3.4)
                          : undefined;
                  const ecoTotal = ecoBase !== undefined ? ecoBase + Math.round((ecoBase * ecoGstPct) / 100) : undefined;
                  const peTotal = peBase !== undefined ? peBase + Math.round((peBase * Math.max(ecoGstPct, 12)) / 100) : undefined;
                  const bizTotal = bizBase !== undefined ? bizBase + Math.round((bizBase * Math.max(ecoGstPct, 12)) / 100) : undefined;

                  return (
                    <tr key={f._id || `${f.flightNumber}-${f.departureUtc}`}>
                      <td style={tdStyle}><strong>{f.flightNumber}</strong></td>
                      <td style={tdStyle}>{f.originIata} → {f.destinationIata}</td>
                      <td style={tdStyle}>
                        <div className="mono" style={{ fontSize: 11.5 }}>{fmtUtc(f.departureUtc)}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{fmtIst(f.departureUtc)}</div>
                      </td>
                      <td style={tdStyle}>
                        <div className="mono" style={{ fontSize: 11.5 }}>{fmtUtc(f.arrivalUtc)}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{fmtIst(f.arrivalUtc)}</div>
                      </td>
                      <td style={tdStyle}>{f.aircraftModel} ({f.aircraftRegistration})</td>
                      <td style={tdStyle}>{f.seatsAvailable ?? '—'} / {f.seatsTotal ?? '—'}</td>
                      <td style={tdStyle}>
                        <div style={{ display: 'grid', gap: 2, fontSize: 11.5, whiteSpace: 'nowrap' }}>
                          <div><span style={{ color: 'var(--text-muted)' }}>Eco:</span> <strong>{ecoTotal !== undefined ? fmtINR(ecoTotal) : '—'}</strong></div>
                          <div><span style={{ color: 'var(--text-muted)' }}>PE:</span> <strong>{peTotal !== undefined ? fmtINR(peTotal) : '—'}</strong></div>
                          <div><span style={{ color: 'var(--accent)' }}>Biz:</span> <strong>{bizTotal !== undefined ? fmtINR(bizTotal) : '—'}</strong></div>
                        </div>
                      </td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <Pill text={f.status} tone={f.status === 'DELAYED' ? 'amber' : f.status === 'CANCELLED' ? 'red' : 'green'} />
                          {f.waitingForCrew && <Pill text="WAIT CREW" tone="amber" />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (tab === 'overview') {
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
          <StatCard label="Service Status" value={String(d.status || 'ok').toUpperCase()} sub={d.service} />
          <StatCard label="Platform Phase" value={String(d.phase || '2.0').replace(/_/g, ' ')} />
          <StatCard label="Payment Mode" value={String(d.paymentMode || 'sandbox').toUpperCase()} />
          <StatCard label="Clock Mode" value={String(d.clockMode || 'PAUSED')} sub={d.simTime ? new Date(d.simTime).toISOString().slice(0, 10) : ''} />
        </div>
        <div>
          <h3 style={{ fontSize: 18, marginBottom: 8 }}>Global Hub &amp; Route Network Map</h3>
          <RouteNetworkMap />
        </div>
      </div>
    );
  }

  if (tab === 'readiness' && d.gate && Array.isArray(d.items)) {
    const pct = d.gate.totalMandatory ? Math.round((d.gate.approvedCount / d.gate.totalMandatory) * 100) : 0;
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          <StatCard label="Launch Gate" value={d.gate.passed ? 'OPEN' : 'BLOCKED'} sub={`${d.gate.approvedCount}/${d.gate.totalMandatory} approved (${pct}%)`} />
          <StatCard label="Commercial Ops" value={d.launchState?.commercialOperationsStarted ? 'ACTIVE' : 'NOT STARTED'} />
          <StatCard label="Open Blockers" value={String(d.gate.blockers.length)} />
        </div>
        <p style={{ fontSize: 12, color: 'var(--warning)', margin: 0 }}>{d.gate.legalDisclaimer}</p>
        <div style={{ overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead><tr><th style={thStyle}>Code</th><th style={thStyle}>Item</th><th style={thStyle}>Owner</th><th style={thStyle}>Status</th><th style={thStyle}>Evidence</th><th style={thStyle}>Action</th></tr></thead>
            <tbody>
              {d.items.map((item: any) => {
                const isApproved = item.status === 'APPROVED' && item.evidenceVerified;
                const isEditing = editingCode === item.itemCode;
                return (
                  <React.Fragment key={item.itemCode}>
                    <tr>
                      <td style={tdStyle}><strong>{item.itemCode}</strong></td>
                      <td style={tdStyle}>
                        {item.title}
                        {item.evidenceFileRef && (
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                            Evidence: {item.evidenceFileRef}
                          </div>
                        )}
                      </td>
                      <td style={tdStyle}>{item.ownerName}</td>
                      <td style={tdStyle}><Pill text={item.status} tone={item.status === 'APPROVED' ? 'green' : 'amber'} /></td>
                      <td style={tdStyle}><Pill text={item.evidenceVerified ? 'VERIFIED' : 'UNVERIFIED'} tone={item.evidenceVerified ? 'green' : 'red'} /></td>
                      <td style={tdStyle}>
                        {onApproveReadiness && !isApproved ? (
                          <button
                            className="btn-outline"
                            style={{ fontSize: 11, padding: '5px 10px' }}
                            onClick={() => {
                              if (isEditing) {
                                setEditingCode(null);
                              } else {
                                setEditingCode(item.itemCode);
                                setEvidenceRef(item.evidenceFileRef || `vault://evidence/${item.itemCode.toLowerCase()}.pdf`);
                              }
                            }}
                          >
                            {isEditing ? 'Cancel' : 'Verify & Approve'}
                          </button>
                        ) : (
                          <Pill text="DONE" tone="green" />
                        )}
                      </td>
                    </tr>
                    {isEditing && onApproveReadiness && (
                      <tr>
                        <td colSpan={6} style={{ ...tdStyle, background: 'var(--bg)' }}>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, alignItems: 'end' }}>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>Evidence file reference</div>
                              <input
                                className="input"
                                value={evidenceRef}
                                onChange={(e) => setEvidenceRef(e.target.value)}
                                placeholder="vault://evidence/aoc-01.pdf"
                              />
                            </div>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>Expiry date</div>
                              <input
                                className="input"
                                type="date"
                                value={expiryDate}
                                onChange={(e) => setExpiryDate(e.target.value)}
                              />
                            </div>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>Approval note</div>
                              <input
                                className="input"
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                              />
                            </div>
                            <button
                              className="btn-primary"
                              disabled={submitting || !evidenceRef.trim() || !expiryDate}
                              onClick={async () => {
                                setSubmitting(true);
                                try {
                                  await onApproveReadiness({
                                    itemCode: item.itemCode,
                                    evidenceFileRef: evidenceRef.trim(),
                                    expiryDate: new Date(`${expiryDate}T23:59:59.000Z`).toISOString(),
                                    note: note.trim() || 'Verified and approved.',
                                  });
                                  setEditingCode(null);
                                } finally {
                                  setSubmitting(false);
                                }
                              }}
                            >
                              {submitting ? 'Approving...' : `Confirm Approve ${item.itemCode}`}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (tab === 'sms' && Array.isArray(d)) {
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        {d.map((s: any) => (
          <StatCard key={s.code} label={`${s.code} · ${s.period}`} value={`${s.currentValue} ${s.unit}`} sub={`Target: ${s.targetValue} ${s.unit} (${s.dataLabel})`} />
        ))}
      </div>
    );
  }

  if (tab === 'airworthiness' && Array.isArray(d)) {
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={tableStyle}>
          <thead><tr><th style={thStyle}>Tail</th><th style={thStyle}>Model</th><th style={thStyle}>Hours / Cycles</th><th style={thStyle}>Engine Health</th><th style={thStyle}>Open Defects</th><th style={thStyle}>Reserve</th><th style={thStyle}>Dispatch Gate</th></tr></thead>
          <tbody>
            {d.map((t: any) => (
              <tr key={t.registration}>
                <td style={tdStyle}><strong>{t.registration}</strong></td>
                <td style={tdStyle}>{t.modelCode}</td>
                <td style={tdStyle}>{t.totalFlightHours}h / {t.totalCycles}c</td>
                <td style={tdStyle}><Pill text={t.engineHealthEstimate?.oilConsumptionStatus || 'NORMAL'} tone={t.engineHealthEstimate?.oilConsumptionStatus === 'NORMAL' ? 'green' : 'amber'} /></td>
                <td style={tdStyle}>{t.defects?.filter((x: any) => !x.resolved).length ?? 0}</td>
                <td style={tdStyle}>{fmtINR(t.maintenanceReserveINR)}</td>
                <td style={tdStyle}>
                  {onCheckDispatch && (
                    <button className="btn-outline" style={{ fontSize: 11, padding: '5px 10px' }} onClick={() => void onCheckDispatch(t.registration)}>
                      Check Dispatch
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (tab === 'stations' && Array.isArray(d)) {
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={tableStyle}>
          <thead><tr><th style={thStyle}>Station</th><th style={thStyle}>City / Country</th><th style={thStyle}>Gates / Stands</th><th style={thStyle}>Slots</th><th style={thStyle}>Readiness</th></tr></thead>
          <tbody>
            {d.map((st: any) => (
              <tr key={st.iata}>
                <td style={tdStyle}><strong>{st.iata}</strong> {st.isHub && <Pill text="HUB" tone="gold" />}</td>
                <td style={tdStyle}>{st.city}, {st.country}</td>
                <td style={tdStyle}>{st.totalGates} gates ({st.contactStands} contact / {st.remoteStands} remote)</td>
                <td style={tdStyle}>{st.slots?.length ?? 0}</td>
                <td style={tdStyle}><Pill text={`${st.readinessScorePct ?? 0}%`} tone={st.readinessScorePct === 100 ? 'green' : 'amber'} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (tab === 'traffic' && Array.isArray(d)) {
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={tableStyle}>
          <thead><tr><th style={thStyle}>Route</th><th style={thStyle}>Pair</th><th style={thStyle}>Status</th><th style={thStyle}>Origin / Dest Slot</th><th style={thStyle}>Overflight / Landing</th><th style={thStyle}>Action</th></tr></thead>
          <tbody>
            {d.map((r: any) => (
              <tr key={r.routeCode}>
                <td style={tdStyle}><strong>{r.routeCode}</strong></td>
                <td style={tdStyle}>{r.countryPair}</td>
                <td style={tdStyle}><Pill text={r.status} tone={r.status === 'APPROVED' ? 'green' : 'red'} /></td>
                <td style={tdStyle}>{r.originSlotApproved ? 'Yes' : 'No'} / {r.destinationSlotApproved ? 'Yes' : 'No'}</td>
                <td style={tdStyle}>{r.overflightPermitsApproved ? 'Yes' : 'No'} / {r.landingPermitApproved ? 'Yes' : 'No'}</td>
                <td style={tdStyle}>
                  {onCheckRouteLaunch && (
                    <button className="btn-outline" style={{ fontSize: 11, padding: '5px 10px' }} onClick={() => void onCheckRouteLaunch(r.routeCode)}>
                      Check Launch
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (tab === 'ledger' && Array.isArray(d.rows)) {
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
          <StatCard label="Trial Balance" value={d.balanced ? 'BALANCED' : 'IMBALANCED'} sub={`${d.entryCount} posted entries`} />
          <StatCard label="Cash Balance" value={fmtINR(d.highlights?.cashReceivedBalanceINR)} />
          <StatCard label="Deferred Ticket Rev" value={fmtINR(d.highlights?.deferredTicketRevenueINR)} />
          <StatCard label="Flown Revenue" value={fmtINR(d.highlights?.flownPassengerRevenueINR)} />
          <StatCard label="Refund Liability" value={fmtINR(d.highlights?.refundLiabilityINR)} />
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead><tr><th style={thStyle}>Code</th><th style={thStyle}>Account</th><th style={thStyle}>Type</th><th style={thStyle}>Debit</th><th style={thStyle}>Credit</th><th style={thStyle}>Net</th></tr></thead>
            <tbody>
              {d.rows.map((r: any) => (
                <tr key={r.code}>
                  <td style={tdStyle}><strong>{r.code}</strong></td>
                  <td style={tdStyle}>{r.name}</td>
                  <td style={tdStyle}><Pill text={r.type} /></td>
                  <td style={tdStyle}>{fmtINR(r.debitINR)}</td>
                  <td style={tdStyle}>{fmtINR(r.creditINR)}</td>
                  <td style={tdStyle}><strong>{fmtINR(r.netBalanceINR)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (tab === 'cargo' && Array.isArray(d)) {
    return (
      <div style={{ display: 'grid', gap: 10 }}>
        {d.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No cargo bookings logged yet. Use the form above to record belly-hold cargo or test the Dangerous Goods gate.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>AWB</th>
                  <th style={thStyle}>Flight</th>
                  <th style={thStyle}>Route</th>
                  <th style={thStyle}>Category</th>
                  <th style={thStyle}>Chargeable Wt</th>
                  <th style={thStyle}>Revenue</th>
                  <th style={thStyle}>DG Gate</th>
                </tr>
              </thead>
              <tbody>
                {d.map((b: any) => (
                  <tr key={b._id || b.awbNumber}>
                    <td style={tdStyle} className="mono"><strong>{b.awbNumber}</strong></td>
                    <td style={tdStyle}>{b.flightNumber}</td>
                    <td style={tdStyle}>{b.routeCode}</td>
                    <td style={tdStyle}>{b.category}</td>
                    <td style={tdStyle} className="mono">{b.chargeableWeightKg} kg</td>
                    <td style={tdStyle}>{fmtINR(b.revenueINR)}</td>
                    <td style={tdStyle}>
                      <Pill text={b.accepted ? 'ACCEPTED' : 'BLOCKED'} tone={b.accepted ? 'green' : 'red'} />
                      {(b.rejectionReasons ?? []).length > 0 && (
                        <div style={{ fontSize: 10.5, color: 'var(--error)', marginTop: 3 }}>
                          {b.rejectionReasons.join(' · ')}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (tab === 'kpis' && Array.isArray(d)) {
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
        {d.map((k: any) => (
          <div key={k.key} style={{ padding: 14, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{k.name}</strong>
              <Pill text={k.dataLabel} />
            </div>
            <div style={{ fontSize: 13, marginTop: 6, color: 'var(--primary)', fontWeight: 600 }}>{k.formula}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>Excludes: {k.exclusions}</div>
          </div>
        ))}
      </div>
    );
  }

  if (tab === 'competitors' && Array.isArray(d)) {
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={tableStyle}>
          <thead><tr><th style={thStyle}>Carrier</th><th style={thStyle}>Segment</th><th style={thStyle}>Price</th><th style={thStyle}>Connections</th><th style={thStyle}>Service</th><th style={thStyle}>Label</th></tr></thead>
          <tbody>
            {d.map((c: any) => (
              <tr key={c.carrierCode}>
                <td style={tdStyle}><strong>{c.carrierName}</strong> ({c.carrierCode})</td>
                <td style={tdStyle}>{c.segment}</td>
                <td style={tdStyle}>{c.displayMetrics?.priceScore}</td>
                <td style={tdStyle}>{c.displayMetrics?.connectionQualityScore}</td>
                <td style={tdStyle}>{c.displayMetrics?.serviceScore}</td>
                <td style={tdStyle}><Pill text={c.dataLabel} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (tab === 'ai' && Array.isArray(d)) {
    return (
      <div style={{ display: 'grid', gap: 12 }}>
        {d.map((a: any) => (
          <div key={a.agentId} style={{ padding: 14, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <strong>{a.name} ({a.agentId})</strong>
              <Pill text={`Limit: ${fmtINR(a.humanApprovalLimitINR)}`} tone="amber" />
            </div>
            <p style={{ fontSize: 13, margin: '6px 0' }}>{a.purpose}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {a.prohibitedActions?.map((p: string) => <Pill key={p} text={`BLOCKED: ${p}`} tone="red" />)}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (tab === 'sources' && Array.isArray(d)) {
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={tableStyle}>
          <thead><tr><th style={thStyle}>Source</th><th style={thStyle}>Owner</th><th style={thStyle}>Label</th><th style={thStyle}>Quality</th><th style={thStyle}>Commercial Free?</th></tr></thead>
          <tbody>
            {d.map((s: any) => (
              <tr key={s.sourceKey}>
                <td style={tdStyle}><strong>{s.sourceName}</strong><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.updateFrequency}</div></td>
                <td style={tdStyle}>{s.owner}</td>
                <td style={tdStyle}><Pill text={s.dataLabel} /></td>
                <td style={tdStyle}>{s.qualityScore}/100</td>
                <td style={tdStyle}><Pill text={s.commercialUseAllowed ? 'YES' : 'NO'} tone={s.commercialUseAllowed ? 'green' : 'amber'} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (tab === 'costs' && Array.isArray(d.items)) {
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          <StatCard label="Est. Monthly Production" value={fmtINR(d.estimatedMonthlyTotalINR)} />
          <StatCard label="Active Limit Warnings" value={String(d.warnings?.length ?? 0)} />
        </div>
        <div style={{ width: '100%', height: 220, background: 'var(--bg)', borderRadius: 12, padding: 12, border: '1px solid var(--border)' }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={d.items}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(201,162,75,0.25)" />
              <XAxis dataKey="serviceKey" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip />
              <Bar dataKey="estimatedMonthlyProductionINR" fill="#C9A24B" name="Est. Monthly INR" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead><tr><th style={thStyle}>Service</th><th style={thStyle}>Tier</th><th style={thStyle}>Usage</th><th style={thStyle}>Est. Monthly</th><th style={thStyle}>Commercial Free?</th></tr></thead>
            <tbody>
              {d.items.map((i: any) => (
                <tr key={i.serviceKey}>
                  <td style={tdStyle}><strong>{i.serviceName}</strong><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{i.freeLimitSummary}</div></td>
                  <td style={tdStyle}><Pill text={i.tierType} tone={i.tierType === 'GENUINELY_FREE' ? 'green' : i.tierType === 'PAID_LICENCE_REQUIRED' ? 'red' : 'amber'} /></td>
                  <td style={tdStyle}>{i.currentUsagePct}%</td>
                  <td style={tdStyle}>{fmtINR(i.estimatedMonthlyProductionINR)}</td>
                  <td style={tdStyle}><Pill text={i.commercialUsePermittedOnFreeTier ? 'YES' : 'NO'} tone={i.commercialUsePermittedOnFreeTier ? 'green' : 'red'} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Structured visual fallback (no raw JSON dumps)
  if (Array.isArray(data)) {
    if (data.length === 0) {
      return <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No records available yet.</p>;
    }
    const cols = Array.from(
      new Set(data.flatMap((row) => (row && typeof row === 'object' ? Object.keys(row as Record<string, unknown>) : [])))
    ).slice(0, 8);
    return (
      <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 10 }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c} style={thStyle}>{c.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ')}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, idx) => {
              const obj = (row ?? {}) as Record<string, unknown>;
              return (
                <tr key={idx}>
                  {cols.map((c) => {
                    const v = obj[c];
                    const display =
                      v === null || v === undefined
                        ? '—'
                        : typeof v === 'boolean'
                          ? v ? 'Yes' : 'No'
                          : typeof v === 'object'
                            ? Array.isArray(v) ? `${v.length} item(s)` : 'Details'
                            : String(v);
                    return <td key={c} style={tdStyle}>{display}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  if (typeof data === 'object' && data !== null) {
    const entries = Object.entries(data as Record<string, unknown>);
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        {entries.map(([k, v]) => {
          const display =
            v === null || v === undefined
              ? '—'
              : typeof v === 'boolean'
                ? v ? 'Yes' : 'No'
                : typeof v === 'object'
                  ? Array.isArray(v) ? `${v.length} item(s)` : 'Available'
                  : String(v);
          return (
            <div key={k} style={{ padding: 12, borderRadius: 10, background: 'var(--bg)', border: '1px solid var(--border)' }}>
              <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ')}
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>{display}</div>
            </div>
          );
        })}
      </div>
    );
  }

  return <p style={{ fontSize: 13 }}>{String(data)}</p>;
}
