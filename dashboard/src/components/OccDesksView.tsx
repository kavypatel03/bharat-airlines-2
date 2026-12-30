import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  Fuel,
  Plane,
  ShieldAlert,
  Users,
  Wrench,
  Utensils,
  Hotel,
  RefreshCcw,
} from 'lucide-react';

const DESKS = [
  { key: 'network', label: 'Network Control', path: '/occ/network', icon: <Activity size={13} /> },
  { key: 'aog', label: 'Grounded (AOG)', path: '/occ/aog', icon: <Wrench size={13} /> },
  { key: 'warnings', label: 'Early Warnings', path: '/occ/early-warnings', icon: <AlertTriangle size={13} /> },
  { key: 'crisis', label: 'Crisis Desk', path: '/occ/crisis', icon: <ShieldAlert size={13} /> },
  { key: 'security', label: 'Security Desk', path: '/occ/security', icon: <ShieldAlert size={13} /> },
  { key: 'daily', label: 'Daily Report', path: '/occ/daily-report', icon: <BarChart3 size={13} /> },
  { key: 'crew', label: 'Crew Desk', path: '/occ/crew-desk', icon: <Users size={13} /> },
  { key: 'ground', label: 'Ground & Catering', path: '/occ/ground-catering', icon: <Utensils size={13} /> },
  { key: 'fuel', label: 'Fuel Desk', path: '/occ/fuel-desk', icon: <Fuel size={13} /> },
  { key: 'hoteltaxi', label: 'Hotel & Taxi', path: '/occ/hotel-taxi', icon: <Hotel size={13} /> },
  { key: 'disruptions', label: 'Disruptions', path: '/occ/disruptions', icon: <Building2 size={13} /> },
] as const;

function prettyKey(k: string): string {
  return k
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

function renderStructuredValue(val: unknown): React.ReactNode {
  if (val === null || val === undefined) return <span style={{ color: 'var(--text-muted)' }}>—</span>;
  if (typeof val === 'boolean') return <span style={{ color: val ? 'var(--success)' : 'var(--warning)', fontWeight: 700 }}>{val ? 'YES' : 'NO'}</span>;
  if (typeof val === 'number') return <span className="mono">{val.toLocaleString('en-IN')}</span>;
  if (typeof val === 'string') return <span>{val}</span>;
  if (Array.isArray(val)) {
    if (val.length === 0) return <span style={{ color: 'var(--text-muted)' }}>None (0)</span>;
    if (typeof val[0] !== 'object') {
      return (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {val.map((item, idx) => (
            <span key={idx} className="badge">{String(item)}</span>
          ))}
        </div>
      );
    }
    const cols = Array.from(new Set(val.flatMap((row) => Object.keys(row as Record<string, unknown>)))).slice(0, 7);
    return (
      <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 10 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: 'var(--surface-elevated)', borderBottom: '1px solid var(--border)' }}>
              {cols.map((c) => (
                <th key={c} className="mono" style={{ textAlign: 'left', padding: '8px 10px', fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.06em' }}>
                  {prettyKey(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {val.map((row, idx) => {
              const obj = row as Record<string, unknown>;
              return (
                <tr key={idx} style={{ borderBottom: '1px solid var(--border)' }}>
                  {cols.map((c) => {
                    const cell = obj[c];
                    const text =
                      cell === null || cell === undefined
                        ? '—'
                        : typeof cell === 'object'
                          ? JSON.stringify(cell)
                          : String(cell);
                    return (
                      <td key={c} style={{ padding: '8px 10px', color: 'var(--text)', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {text}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }
  return <span className="mono" style={{ fontSize: 11 }}>{JSON.stringify(val)}</span>;
}

export function OccDesksView({
  apiFetch,
}: {
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
}) {
  const [active, setActive] = useState<(typeof DESKS)[number]>(DESKS[0]);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [releaseFlightNo, setReleaseFlightNo] = useState('');
  const [releaseResult, setReleaseResult] = useState<{ ok: boolean; body: unknown } | null>(null);

  async function loadDesk(desk: (typeof DESKS)[number]) {
    setActive(desk);
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ data: Record<string, unknown> }>(desk.path);
      setData(res.data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDesk(DESKS[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function testDispatchRelease(e: React.FormEvent) {
    e.preventDefault();
    if (!releaseFlightNo.trim()) return;
    setReleaseResult(null);
    try {
      const res = await apiFetch<{ data: unknown }>(`/occ/dispatch-release/${releaseFlightNo.trim().toUpperCase()}/release`, {
        method: 'POST',
      });
      setReleaseResult({ ok: true, body: res.data });
    } catch (err) {
      setReleaseResult({ ok: false, body: (err as Error).message });
    }
  }

  const scalarEntries = data
    ? Object.entries(data).filter(([, v]) => typeof v !== 'object' || v === null)
    : [];
  const complexEntries = data
    ? Object.entries(data).filter(([, v]) => typeof v === 'object' && v !== null)
    : [];

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {/* Desk Selector Pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
        {DESKS.map((d) => {
          const isActive = active.key === d.key;
          return (
            <button
              key={d.key}
              type="button"
              className={isActive ? 'btn-primary' : 'btn-outline'}
              style={{ fontSize: 11.5, padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              onClick={() => void loadDesk(d)}
            >
              {d.icon}
              {d.label}
            </button>
          );
        })}
      </div>

      {/* Dispatch Release Safety Gate Card */}
      <form
        onSubmit={(e) => void testDispatchRelease(e)}
        style={{
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          flexWrap: 'wrap',
          padding: '12px 14px',
          borderRadius: 12,
          background: 'var(--bg)',
          border: '1px solid var(--border)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 700, color: 'var(--primary)' }}>
          <Plane size={14} /> Flight Plan &amp; Dispatch Release Gate
        </span>
        <input
          className="input mono"
          style={{ width: 170, padding: '6px 10px' }}
          placeholder="Flight e.g. BH402"
          value={releaseFlightNo}
          onChange={(e) => setReleaseFlightNo(e.target.value)}
        />
        <button type="submit" className="btn-primary" style={{ padding: '6px 14px' }}>
          Run Safety Check &amp; Release
        </button>
      </form>

      {releaseResult && (
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            border: `1px solid ${releaseResult.ok ? 'var(--success)' : 'var(--error)'}`,
            background: releaseResult.ok ? 'var(--success-soft)' : 'var(--error-soft)',
            fontSize: 12,
          }}
        >
          <strong style={{ color: releaseResult.ok ? 'var(--success)' : 'var(--error)' }}>
            {releaseResult.ok ? 'DISPATCH RELEASED' : 'DISPATCH BLOCKED'}
          </strong>
          <div style={{ marginTop: 6 }}>{renderStructuredValue(releaseResult.body)}</div>
        </div>
      )}

      {error && (
        <div style={{ padding: 12, borderRadius: 10, border: '1px solid var(--error)', background: 'var(--error-soft)', color: 'var(--error)', fontSize: 12 }}>
          {error}
        </div>
      )}

      {/* Structured Desk View */}
      <div style={{ display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {active.icon} {active.label}
          </strong>
          <button type="button" className="btn-outline" style={{ padding: '5px 10px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 5 }} onClick={() => void loadDesk(active)}>
            <RefreshCcw size={12} /> {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {scalarEntries.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            {scalarEntries.map(([k, v]) => (
              <div key={k} style={{ padding: 13, borderRadius: 10, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.07em', marginBottom: 4 }}>
                  {prettyKey(k).toUpperCase()}
                </div>
                <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>
                  {renderStructuredValue(v)}
                </div>
              </div>
            ))}
          </div>
        )}

        {complexEntries.map(([k, v]) => (
          <div key={k} style={{ padding: 14, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)', display: 'grid', gap: 10 }}>
            <div className="mono" style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', letterSpacing: '0.06em' }}>
              {prettyKey(k).toUpperCase()}
            </div>
            {renderStructuredValue(v)}
          </div>
        ))}
      </div>
    </div>
  );
}
