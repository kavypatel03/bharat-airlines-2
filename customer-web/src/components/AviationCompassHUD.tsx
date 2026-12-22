import { motion, useScroll, useTransform } from 'framer-motion';

export function AviationCompassHUD({ reduceMotion }: { reduceMotion: boolean }) {
  const { scrollYProgress } = useScroll();
  const rotate = useTransform(scrollYProgress, [0, 1], [0, 360]);
  const altitude = useTransform(scrollYProgress, [0, 1], [0, 390]);
  const ringOpacity = useTransform(scrollYProgress, [0, 0.08, 0.96, 1], [0, 1, 1, 0.7]);

  if (reduceMotion) return null;

  return (
    <motion.aside
      aria-hidden="true"
      style={{
        position: 'fixed',
        right: 22,
        bottom: 22,
        zIndex: 60,
        opacity: ringOpacity,
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 6,
      }}
      className="hide-mobile"
    >
      <div
        style={{
          width: 78,
          height: 78,
          borderRadius: '50%',
          background: 'rgba(26, 20, 30, 0.88)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(194, 158, 110, 0.55)',
          boxShadow: '0 12px 32px rgba(22, 12, 26, 0.28)',
          display: 'grid',
          placeItems: 'center',
          position: 'relative',
        }}
      >
        <motion.svg
          width="66"
          height="66"
          viewBox="0 0 66 66"
          style={{ rotate }}
        >
          <circle cx="33" cy="33" r="30" fill="none" stroke="rgba(194,158,110,0.3)" strokeWidth="1" />
          {Array.from({ length: 12 }).map((_, i) => (
            <line
              key={i}
              x1="33"
              y1="4"
              x2="33"
              y2={i % 3 === 0 ? '11' : '8'}
              stroke={i === 0 ? '#E5CFA0' : 'rgba(194,158,110,0.65)'}
              strokeWidth={i % 3 === 0 ? '1.5' : '1'}
              transform={`rotate(${i * 30} 33 33)`}
            />
          ))}
          <polygon points="33,12 36,33 33,29 30,33" fill="#C29E6E" />
          <polygon points="33,54 36,33 33,37 30,33" fill="rgba(255,255,255,0.4)" />
        </motion.svg>
        <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#E5CFA0', position: 'absolute' }} />
      </div>
      <div
        style={{
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: '0.16em',
          color: '#E5CFA0',
          background: 'rgba(26,20,30,0.88)',
          padding: '3px 8px',
          borderRadius: 999,
          border: '1px solid rgba(194,158,110,0.4)',
        }}
      >
        FL <motion.span>{useTransform(altitude, (v) => String(Math.round(v)).padStart(3, '0'))}</motion.span>
      </div>
    </motion.aside>
  );
}
