import React from 'react';

export function MiniSparkline({
  values,
  color = '#2BB3A3',
  height = 30,
}: {
  values: number[];
  color?: string;
  height?: number;
}) {
  const safe = values.length >= 2 ? values : [0, values[0] ?? 0];
  const min = Math.min(...safe);
  const max = Math.max(...safe);
  const range = Math.max(1, max - min);
  const width = 160;

  const points = safe.map((v, i) => {
    const x = (i / Math.max(1, safe.length - 1)) * width;
    const y = height - 4 - ((v - min) / range) * (height - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const linePath = `M ${points.join(' L ')}`;
  const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`;
  const gradId = `sp-${color.replace(/[^a-z0-9]/gi, '')}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      style={{ width: '100%', height, display: 'block', overflow: 'visible' }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function KpiMetricCard({
  label,
  value,
  sub,
  color,
  icon,
  sparkValues,
  onClick,
}: {
  label: string;
  value: string;
  sub: string;
  color: string;
  icon: React.ReactNode;
  sparkValues: number[];
  onClick?: () => void;
}) {
  return (
    <div
      className="kpi-card"
      style={{ ['--kpi-color' as string]: color, cursor: onClick ? 'pointer' : 'default' }}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); } : undefined}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span className="mono" style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.09em' }}>
          {label}
        </span>
        <span style={{ color, opacity: 0.9, display: 'grid', placeItems: 'center' }}>{icon}</span>
      </div>
      <div className="mono" style={{ fontSize: 23, fontWeight: 700, color: 'var(--text)', lineHeight: 1.1 }}>
        {value}
      </div>
      <MiniSparkline values={sparkValues} color={color} height={26} />
      <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{sub}</span>
        {onClick && <span style={{ color, fontWeight: 600 }}>Open →</span>}
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  badge,
  rightSlot,
}: {
  title: string;
  subtitle: string;
  badge?: string;
  rightSlot?: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 12,
        flexWrap: 'wrap',
        paddingBottom: 14,
        borderBottom: '1px solid var(--border)',
        marginBottom: 14,
      }}
    >
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 18 }}>{title}</h2>
          {badge && (
            <span className="badge" style={{ color: 'var(--primary)', borderColor: 'rgba(43,179,163,0.35)', background: 'var(--primary-soft)' }}>
              {badge}
            </span>
          )}
        </div>
        <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{subtitle}</p>
      </div>
      {rightSlot && <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>{rightSlot}</div>}
    </div>
  );
}

