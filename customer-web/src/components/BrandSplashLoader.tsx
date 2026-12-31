import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const SESSION_KEY = 'bharat_airlines_splash_seen';

const STARS = [
  { x: 14, y: 22, r: 1.5, d: 0.1 },
  { x: 28, y: 68, r: 1.2, d: 0.3 },
  { x: 76, y: 18, r: 1.6, d: 0.2 },
  { x: 84, y: 58, r: 1.3, d: 0.45 },
  { x: 22, y: 42, r: 1.0, d: 0.6 },
  { x: 64, y: 78, r: 1.2, d: 0.25 },
  { x: 90, y: 34, r: 1.1, d: 0.5 },
  { x: 40, y: 14, r: 1.4, d: 0.35 },
  { x: 52, y: 86, r: 1.2, d: 0.4 },
  { x: 10, y: 78, r: 1.3, d: 0.15 },
];

/**
 * Luxury flagship airline entrance animation: rotating brass compass medallion,
 * curved great-circle jet flight with contrail, shimmering metallic gold भारत reveal,
 * and smooth runway progress exit. Respects prefers-reduced-motion.
 */
export function BrandSplashLoader({ onComplete }: { onComplete?: () => void }) {
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    return sessionStorage.getItem(SESSION_KEY) !== '1';
  });

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      sessionStorage.setItem(SESSION_KEY, '1');
      setVisible(false);
      onComplete?.();
    }, 2450);
    return () => window.clearTimeout(timer);
  }, [visible, onComplete]);

  function skip() {
    sessionStorage.setItem(SESSION_KEY, '1');
    setVisible(false);
    onComplete?.();
  }

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-label="Bharat Airlines loading screen"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, y: -18, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            overflow: 'hidden',
            background: 'radial-gradient(circle at 50% 42%, #13443e 0%, #0a2825 56%, #041311 100%)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {/* Ambient warm golden halo breathing softly behind crest */}
          <motion.div
            aria-hidden="true"
            initial={{ scale: 0.72, opacity: 0 }}
            animate={{ scale: [0.78, 1.08, 1.0], opacity: [0, 0.42, 0.28] }}
            transition={{ duration: 2.1, ease: 'easeOut' }}
            style={{
              position: 'absolute',
              width: 520,
              height: 520,
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(224,186,114,0.34) 0%, rgba(224,186,114,0.06) 48%, rgba(224,186,114,0) 74%)',
              pointerEvents: 'none',
            }}
          />

          {/* Subtle golden horizon stars / constellation shimmer */}
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
          >
            {STARS.map((s, i) => (
              <motion.circle
                key={i}
                cx={s.x}
                cy={s.y}
                r={s.r * 0.22}
                fill="#e7c985"
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.75, 0.25] }}
                transition={{ duration: 1.9, delay: s.d, repeat: Infinity, repeatType: 'reverse' }}
              />
            ))}
          </svg>

          <div style={{ position: 'relative', textAlign: 'center', display: 'grid', gap: 16, justifyItems: 'center', padding: 20 }}>
            <svg width="360" height="210" viewBox="0 0 360 210" style={{ maxWidth: '90vw', overflow: 'visible' }}>
              <defs>
                <linearGradient id="baGoldShimmer" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#b8904a" />
                  <stop offset="35%" stopColor="#f6e0a8" />
                  <stop offset="50%" stopColor="#fff7df" />
                  <stop offset="65%" stopColor="#dfc07d" />
                  <stop offset="100%" stopColor="#a9803f" />
                  <animate attributeName="x1" values="-100%;100%" dur="2.2s" repeatCount="indefinite" />
                  <animate attributeName="x2" values="0%;200%" dur="2.2s" repeatCount="indefinite" />
                </linearGradient>
                <linearGradient id="baContrail" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="rgba(232,198,128,0)" />
                  <stop offset="70%" stopColor="rgba(232,198,128,0.55)" />
                  <stop offset="100%" stopColor="rgba(255,244,214,0.95)" />
                </linearGradient>
                <path id="baFlightArc" d="M 32 104 Q 180 12 328 74" />
              </defs>

              {/* Outer rotating delicate brass aviation compass ring */}
              <motion.circle
                cx="180"
                cy="108"
                r="88"
                fill="none"
                stroke="rgba(208,174,106,0.3)"
                strokeWidth="1"
                strokeDasharray="3 7"
                initial={{ opacity: 0, rotate: -30 }}
                animate={{ opacity: 1, rotate: 45 }}
                transition={{ duration: 2.3, ease: 'easeOut' }}
                style={{ transformOrigin: '180px 108px' }}
              />
              <motion.circle
                cx="180"
                cy="108"
                r="76"
                fill="none"
                stroke="#c8a96a"
                strokeWidth="1.2"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 0.55 }}
                transition={{ duration: 1.25, ease: [0.22, 1, 0.36, 1] }}
              />

              {/* Curved great-circle flight path contrail */}
              <motion.path
                d="M 32 104 Q 180 12 328 74"
                fill="none"
                stroke="url(#baContrail)"
                strokeWidth="2.4"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 1.55, ease: [0.22, 1, 0.36, 1] }}
              />

              {/* Flying golden aircraft silhouette riding the great-circle curve! */}
              <g>
                <path
                  d="M 10 0 L -8 -5 L -5 -1 L -12 -1 L -15 -4 L -17 -4 L -15 0 L -17 4 L -15 4 L -12 1 L -5 1 L -8 5 Z"
                  fill="#fff4d6"
                >
                  <animateMotion dur="1.6s" fill="freeze" rotate="auto" calcMode="spline" keyTimes="0;1" keySplines="0.22 1 0.36 1">
                    <mpath href="#baFlightArc" />
                  </animateMotion>
                </path>
              </g>

              {/* Devanagari भारत crest with metallic gold shimmer sweep */}
              <motion.text
                x="180"
                y="128"
                textAnchor="middle"
                fill="url(#baGoldShimmer)"
                fontSize="68"
                fontWeight="700"
                style={{ fontFamily: "'Rozha One', 'Noto Serif Devanagari', serif" }}
                initial={{ opacity: 0, y: 18, scale: 0.88 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.8, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                भारत
              </motion.text>

              {/* Expanding hairline rule */}
              <motion.line
                x1="126"
                y1="146"
                x2="234"
                y2="146"
                stroke="#d6b472"
                strokeWidth="1.2"
                initial={{ scaleX: 0, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 0.85 }}
                transition={{ duration: 0.7, delay: 0.65, ease: 'easeOut' }}
                style={{ transformOrigin: '180px 146px' }}
              />

              {/* Tracked brand wordmark */}
              <motion.text
                x="180"
                y="168"
                textAnchor="middle"
                fill="#f5ecd9"
                fontSize="13"
                fontWeight="600"
                letterSpacing="7"
                style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 0.96, y: 0 }}
                transition={{ duration: 0.6, delay: 0.78 }}
              >
                AIRLINES
              </motion.text>

              {/* Tagline */}
              <motion.text
                x="180"
                y="190"
                textAnchor="middle"
                fill="#99cfc6"
                fontSize="9.5"
                letterSpacing="2.8"
                style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.85 }}
                transition={{ duration: 0.55, delay: 1.05 }}
              >
                CONNECTING INDIA TO THE WORLD
              </motion.text>
            </svg>

            {/* Sleek runway shimmer progress bar */}
            <div style={{ width: 168, height: 2, background: 'rgba(200,169,106,0.2)', borderRadius: 999, overflow: 'hidden' }}>
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: '0%' }}
                transition={{ duration: 2.25, ease: [0.22, 1, 0.36, 1] }}
                style={{ height: '100%', background: 'linear-gradient(90deg, #a9803f, #fff3cf, #c8a96a)' }}
              />
            </div>

            <button
              type="button"
              onClick={skip}
              style={{
                background: 'rgba(200, 169, 106, 0.08)',
                border: '1px solid rgba(200, 169, 106, 0.45)',
                color: '#f6f2ea',
                borderRadius: 999,
                padding: '6px 18px',
                fontSize: 10.5,
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                cursor: 'pointer',
                marginTop: 4,
              }}
            >
              Skip
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
