import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const SESSION_KEY = 'bharat_airlines_splash_seen';

/**
 * Once-per-session skippable brand splash loader featuring the Midnight Green
 * and Champagne Gold भारत AIRLINES mark. Respects prefers-reduced-motion.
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
    }, 1850);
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
          exit={{ opacity: 0, transition: { duration: 0.4 } }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'radial-gradient(circle at 50% 42%, #14493F 0%, #0A2E2A 62%, #061D1A 100%)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <div style={{ textAlign: 'center', display: 'grid', gap: 14, justifyItems: 'center' }}>
            <motion.svg
              width="280"
              height="120"
              viewBox="0 0 280 120"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55 }}
            >
              <motion.path
                d="M42 44 C98 44, 168 38, 228 18"
                fill="none"
                stroke="#C8A96A"
                strokeWidth="2.2"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 1.0, ease: 'easeInOut' }}
              />
              <motion.text
                x="140"
                y="84"
                textAnchor="middle"
                fill="#C8A96A"
                fontSize="58"
                fontWeight="700"
                style={{ fontFamily: "'Rozha One', 'Noto Serif Devanagari', serif" }}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.25 }}
              >
                भारत
              </motion.text>
              <motion.text
                x="140"
                y="108"
                textAnchor="middle"
                fill="#C8A96A"
                fontSize="11"
                letterSpacing="6.5"
                style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.92 }}
                transition={{ duration: 0.5, delay: 0.55 }}
              >
                AIRLINES
              </motion.text>
            </motion.svg>
            <button
              type="button"
              onClick={skip}
              style={{
                background: 'transparent',
                border: '1px solid rgba(200, 169, 106, 0.55)',
                color: '#F6F2EA',
                borderRadius: 999,
                padding: '6px 16px',
                fontSize: 11,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                cursor: 'pointer',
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
