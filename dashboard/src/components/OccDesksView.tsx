import { useEffect, useState } from 'react';

const DESKS = [
  { key: 'network', label: 'Network Control', path: '/occ/network' },
  { key: 'aog', label: 'Grounded (AOG)', path: '/occ/aog' },
  { key: 'warnings', label: 'Early Delay Warning', path: '/occ/early-warnings' },
  { key: 'crisis', label: 'Crisis Desk', path: '/occ/crisis' },
  { key: 'security', label: 'Security Desk', path: '/occ/security' },
  { key: 'daily', label: 'Daily Report', path: '/occ/daily-report' },
  { key: 'crew', label: 'Crew Desk', path: '/occ/crew-desk' },
  { key: 'ground', label: 'Ground & Catering', path: '/occ/ground-catering' },
  { key: 'fuel', label: 'Fuel Desk', path: '/occ/fuel-desk' },
  { key: 'hoteltaxi', label: 'Hotel & Taxi', path: '/occ/hotel-taxi' },
  { key: 'disruptions', label: 'Disruptions', path: '/occ/disruptions' },
] as const;

export function OccDesksView({
  apiFetch,
}: {
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
}) {
  const [active, setActive] = useState<(typeof DESKS)[number]>(DESKS[0]);
  const [data, setData] = useState<unknown>(null);
  const [error, setError] = useState('');
  const [releaseFlightNo, setReleaseFlightNo] = useState('');
  const [releaseOut, setReleaseOut] = useState<string>('');

  async function loadDesk(desk: (typeof DESKS)[number]) {
    setActive(desk);
    setError('');
    try {
      const res = await apiFetch<{ data: unknown }>(desk.path);
      setData(res.data);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void loadDesk(DESKS[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function testDispatchRelease(e: React.FormEvent) {
    e.preventDefault();
    if (!releaseFlightNo.trim()) return;
    setReleaseOut('');
    try {
      const res = await apiFetch<{ data: unknown }>(`/occ/dispatch-release/${releaseFlightNo.trim().toUpperCase()}/release`, {
        method: 'POST',
      });
      setReleaseOut(JSON.stringify(res.data, null, 2));
    } catch (err) {
      setReleaseOut(`BLOCKED: ${(err as Error).message}`);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {DESKS.map((d) => (
          <button
            key={d.key}
            type="button"
            className={active.key === d.key ? 'btn-primary' : 'btn-outline'}
            style={{ fontSize: 11, padding: '5px 10px' }}
            onClick={() => void loadDesk(d)}
          >
            {d.label}
          </button>
        ))}
      </div>

      <form onSubmit={(e) => void testDispatchRelease(e)} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: 10, borderRadius: 10, background: 'var(--bg)', border: '1px solid var(--border)' }}>
        <strong style={{ fontSize: 12 }}>Dispatch Release Check:</strong>
        <input className="input" style={{ width: 150 }} placeholder="Flight e.g. BH402" value={releaseFlightNo} onChange={(e) => setReleaseFlightNo(e.target.value)} />
        <button type="submit" className="btn-outline" style={{ fontSize: 11, padding: '5px 10px' }}>Request Release</button>
      </form>
      {releaseOut && (
        <pre className="mono" style={{ margin: 0, padding: 10, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 11, overflowX: 'auto' }}>
          {releaseOut}
        </pre>
      )}

      {error && <p style={{ fontSize: 12, color: 'var(--error)' }}>{error}</p>}

      <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
          <strong style={{ fontSize: 14 }}>{active.label}</strong>
          <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>{active.path}</span>
        </div>
        <pre className="mono" style={{ margin: 0, fontSize: 11, overflowX: 'auto', maxHeight: 380 }}>
          {data ? JSON.stringify(data, null, 2) : 'Loading desk data...'}
        </pre>
      </div>
    </div>
  );
}
