import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useScroll, useSpring, useTransform, type MotionValue } from 'framer-motion';
import { Plane, X } from 'lucide-react';

interface StopChapter {
  id: string;
  chapter: string;
  country: string;
  landmark: string;
  iata: string;
  timeOfDay: string;
  aircraftLabel: string;
  aircraftSrc: string;
  quote: string;
  distanceKm: number;
  skyGradient: string;
  horizonGlow: string;
  sunPos: { left: string; top: string };
  cutoutSrc: string;
  cutoutWidth: string;
  cutoutBottom: string;
  range: [number, number];
}

const STOPS: StopChapter[] = [
  {
    id: 'india',
    chapter: '01',
    country: 'India',
    landmark: 'Taj Mahal, Agra',
    iata: 'DEL',
    timeOfDay: 'Dawn Departure',
    aircraftLabel: 'B787-9 DREAMLINER',
    aircraftSrc: '/experience/b787_livery_cutout.png',
    quote: 'Rising softly above golden dawn mist — composite grace crafted for India’s global gateway.',
    distanceKm: 0,
    skyGradient: 'linear-gradient(180deg, #271730 0%, #7C4B62 46%, #E8AD84 82%, #F6D8BE 100%)',
    horizonGlow: 'radial-gradient(circle, #FFF4DE 0%, #F1B27A 44%, transparent 72%)',
    sunPos: { left: '66%', top: '28%' },
    cutoutSrc: '/experience/taj_mahal_cutout.png',
    cutoutWidth: 'min(48vw, 600px)',
    cutoutBottom: '6vh',
    range: [0.0, 0.22],
  },
  {
    id: 'uae',
    chapter: '02',
    country: 'United Arab Emirates',
    landmark: 'Burj Khalifa, Dubai',
    iata: 'DXB',
    timeOfDay: 'Golden Morning',
    aircraftLabel: 'B787-9 DREAMLINER',
    aircraftSrc: '/experience/b787_livery_cutout.png',
    quote: 'Passing sunlit glass spires on our live Gulf corridor with transparent tax-included fares.',
    distanceKm: 2195,
    skyGradient: 'linear-gradient(180deg, #1B334E 0%, #5B7E98 50%, #E7C28D 84%, #F7E1BE 100%)',
    horizonGlow: 'radial-gradient(circle, #FFF9E6 0%, #EFC173 45%, transparent 72%)',
    sunPos: { left: '26%', top: '20%' },
    cutoutSrc: '/experience/burj_khalifa_cutout.png',
    cutoutWidth: 'min(22vw, 240px)',
    cutoutBottom: '4vh',
    range: [0.18, 0.42],
  },
  {
    id: 'france',
    chapter: '03',
    country: 'France',
    landmark: 'Eiffel Tower, Paris',
    iata: 'CDG',
    timeOfDay: 'Crisp Afternoon',
    aircraftLabel: 'A350-900 XWB',
    aircraftSrc: '/experience/a350_900_cutout.png',
    quote: 'Transitioning to the whisper-quiet Airbus A350-900 as Europe unfolds beneath the clouds.',
    distanceKm: 6720,
    skyGradient: 'linear-gradient(180deg, #213756 0%, #5D7FA5 52%, #DAC8B9 86%, #EFE6DE 100%)',
    horizonGlow: 'radial-gradient(circle, #FFFFFF 0%, #D9E6F7 44%, transparent 72%)',
    sunPos: { left: '74%', top: '18%' },
    cutoutSrc: '/experience/eiffel_tower_cutout.png',
    cutoutWidth: 'min(28vw, 310px)',
    cutoutBottom: '3vh',
    range: [0.38, 0.62],
  },
  {
    id: 'singapore',
    chapter: '04',
    country: 'Singapore',
    landmark: 'Marina Bay Sands',
    iata: 'SIN',
    timeOfDay: 'Twilight Horizon',
    aircraftLabel: 'B777-300ER',
    aircraftSrc: '/experience/b777_300er_cutout.png',
    quote: 'Long-haul command aboard our twin GE90 flagship connecting Asia-Pacific in calm suites.',
    distanceKm: 10870,
    skyGradient: 'linear-gradient(180deg, #15102B 0%, #4A295E 48%, #BD8262 84%, #E6B99B 100%)',
    horizonGlow: 'radial-gradient(circle, #FFE9C8 0%, #C7826E 45%, transparent 72%)',
    sunPos: { left: '32%', top: '24%' },
    cutoutSrc: '/experience/marina_bay_sands_cutout.png',
    cutoutWidth: 'min(48vw, 580px)',
    cutoutBottom: '7vh',
    range: [0.58, 0.82],
  },
  {
    id: 'australia',
    chapter: '05',
    country: 'Australia',
    landmark: 'Sydney Opera House',
    iata: 'SYD',
    timeOfDay: 'Dawn Arrival',
    aircraftLabel: 'B777-300ER',
    aircraftSrc: '/experience/b777_300er_cutout.png',
    quote: 'Descending smoothly into a new morning — real live booking awaits below.',
    distanceKm: 17170,
    skyGradient: 'linear-gradient(180deg, #0D1B30 0%, #2B4E73 54%, #D9A97D 84%, #F2D7BC 100%)',
    horizonGlow: 'radial-gradient(circle, #FFF5DF 0%, #E0AD78 44%, transparent 72%)',
    sunPos: { left: '64%', top: '24%' },
    cutoutSrc: '/experience/sydney_opera_house_cutout.png',
    cutoutWidth: 'min(52vw, 640px)',
    cutoutBottom: '8vh',
    range: [0.78, 1.0],
  },
];

function CloudCutout({ width = 340, tint = '#FFFFFF', opacity = 0.85, blur = 0 }: { width?: number; tint?: string; opacity?: number; blur?: number }) {
  return (
    <svg
      width={width}
      height={width * 0.34}
      viewBox="0 0 340 116"
      fill="none"
      style={{
        opacity,
        filter: `${blur ? `blur(${blur}px) ` : ''}drop-shadow(0 18px 22px rgba(20, 12, 28, 0.22))`,
      }}
      aria-hidden="true"
    >
      <path
        d="M28 96 C12 96, 6 82, 18 70 C26 60, 42 60, 52 64 C56 36, 84 22, 112 28 C128 8, 166 4, 188 22 C208 8, 240 12, 254 34 C278 28, 304 42, 308 66 C324 66, 332 78, 324 90 C318 96, 304 96, 290 96 Z"
        fill={tint}
      />
      <path
        d="M28 96 C80 96, 260 96, 290 96 C272 88, 228 82, 172 84 C112 86, 60 88, 28 96 Z"
        fill="rgba(35, 18, 45, 0.08)"
      />
    </svg>
  );
}

function LandmarkLayer({
  stop,
  progress,
  mouseX,
  mouseY,
}: {
  stop: StopChapter;
  progress: MotionValue<number>;
  mouseX: MotionValue<number>;
  mouseY: MotionValue<number>;
}) {
  const [start, end] = stop.range;
  const fadeIn = Math.min(end, start + 0.055);
  const fadeOut = Math.max(start, end - 0.055);

  const opacity = useTransform(
    progress,
    stop.id === 'india' ? [0, fadeOut, end] : stop.id === 'australia' ? [start, fadeIn, 1] : [start, fadeIn, fadeOut, end],
    stop.id === 'india' ? [1, 1, 0] : stop.id === 'australia' ? [0, 1, 1] : [0, 1, 1, 0]
  );

  // Separate atmospheric speeds + subtle pointer parallax
  const cutoutX = useTransform(progress, [start, end], ['10%', '-8%']);
  const cutoutScale = useTransform(progress, [start, end], [0.94, 1.06]);
  const echoX = useTransform(progress, [start, end], ['20%', '-18%']);
  const textY = useTransform(progress, [start, end], [24, -24]);

  const ptrLandmarkX = useTransform(mouseX, [-1, 1], [-18, 18]);
  const ptrLandmarkY = useTransform(mouseY, [-1, 1], [-10, 10]);
  const ptrEchoX = useTransform(mouseX, [-1, 1], [-8, 8]);

  return (
    <motion.div style={{ position: 'absolute', inset: 0, opacity, background: stop.skyGradient, pointerEvents: 'none' }}>
      {/* Plane 0: Sun / Moon atmospheric glow */}
      <div
        style={{
          position: 'absolute',
          left: stop.sunPos.left,
          top: stop.sunPos.top,
          width: 380,
          height: 380,
          borderRadius: '50%',
          background: stop.horizonGlow,
          transform: 'translate(-50%, -50%)',
          filter: 'blur(8px)',
          opacity: 0.85,
        }}
      />

      {/* Plane 1: Subtle horizon ground mist */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: '28vh',
          background: 'linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,246,236,0.22) 55%, rgba(22,14,26,0.58) 100%)',
        }}
      />

      {/* Plane 2: Far desaturated silhouette echo of the monument for atmospheric depth */}
      <motion.img
        src={stop.cutoutSrc}
        alt=""
        style={{
          position: 'absolute',
          right: '20vw',
          bottom: stop.cutoutBottom,
          width: `calc(${stop.cutoutWidth} * 0.72)`,
          height: 'auto',
          opacity: 0.14,
          filter: 'brightness(0.15) blur(4px)',
          x: echoX,
          translateX: ptrEchoX,
          zIndex: 1,
        }}
        className="hide-mobile"
      />

      {/* Plane 5: TRUE Isolated Transparent Landmark Cutout — ZERO sky, ZERO box */}
      <motion.div
        style={{
          position: 'absolute',
          right: '6vw',
          bottom: stop.cutoutBottom,
          x: cutoutX,
          scale: cutoutScale,
          translateX: ptrLandmarkX,
          translateY: ptrLandmarkY,
          zIndex: 6,
          transformOrigin: 'bottom center',
        }}
      >
        <img
          src={stop.cutoutSrc}
          alt={`${stop.landmark}, ${stop.country}`}
          style={{
            width: stop.cutoutWidth,
            height: 'auto',
            maxHeight: '72vh',
            objectFit: 'contain',
            display: 'block',
            filter: 'drop-shadow(0 28px 42px rgba(10, 5, 16, 0.52))',
          }}
        />
      </motion.div>

      {/* Editorial Story Typography */}
      <motion.div
        style={{
          position: 'absolute',
          left: '6vw',
          bottom: '19vh',
          maxWidth: 500,
          color: '#FFFFFF',
          y: textY,
          zIndex: 9,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, fontWeight: 700, letterSpacing: '0.22em', textTransform: 'uppercase', color: '#F1D9A8' }}>
          <span>{stop.chapter}</span>
          <span style={{ width: 28, height: 1, background: '#F1D9A8' }} />
          <span>{stop.iata} · {stop.timeOfDay}</span>
        </div>
        <h2 style={{ fontSize: 'clamp(40px, 5.4vw, 68px)', lineHeight: 1.02, color: '#FFFFFF', marginTop: 10, textShadow: '0 10px 28px rgba(0,0,0,0.42)' }}>
          {stop.country}
        </h2>
        <div style={{ fontSize: 16, fontWeight: 600, color: '#F4E1B8', marginTop: 4 }}>{stop.landmark}</div>
        <p style={{ fontSize: 15, color: 'rgba(255,255,255,0.92)', lineHeight: 1.65, marginTop: 10, textShadow: '0 4px 16px rgba(0,0,0,0.3)' }}>
          {stop.quote}
        </p>
      </motion.div>
    </motion.div>
  );
}

export function FlightExperienceModal({
  onClose,
  onBookNow,
}: {
  onClose: () => void;
  onBookNow: () => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ container: scrollerRef });
  const [pct, setPct] = useState(0);
  const transitionedRef = useRef(false);

  // Subtle pointer-tracking 2.5D window parallax
  const rawMouseX = useMotionValue(0);
  const rawMouseY = useMotionValue(0);
  const mouseX = useSpring(rawMouseX, { stiffness: 70, damping: 20 });
  const mouseY = useSpring(rawMouseY, { stiffness: 70, damping: 20 });

  useEffect(() => {
    const unsub = scrollYProgress.on('change', (v) => {
      setPct(Math.round(v * 100));
      if (v >= 0.965 && !transitionedRef.current) {
        transitionedRef.current = true;
        window.setTimeout(onBookNow, 520);
      }
    });
    return () => unsub();
  }, [scrollYProgress, onBookNow]);

  // Curved multi-leg flight arc weaving behind & in front of clouds
  const planeX = useTransform(scrollYProgress, [0, 0.24, 0.48, 0.74, 1], ['-8vw', '22vw', '34vw', '16vw', '50vw']);
  const planeY = useTransform(scrollYProgress, [0, 0.22, 0.48, 0.76, 1], ['54vh', '30vh', '36vh', '26vh', '48vh']);
  const planeRotate = useTransform(scrollYProgress, [0, 0.22, 0.48, 0.76, 1], [-12, -3, 4, -6, 10]);
  const planeScale = useTransform(scrollYProgress, [0, 0.3, 0.56, 0.82, 1], [0.82, 1.06, 0.94, 1.08, 0.78]);
  const ptrPlaneX = useTransform(mouseX, [-1, 1], [-26, 26]);
  const ptrPlaneY = useTransform(mouseY, [-1, 1], [-16, 16]);

  // Smooth fleet cross-fades: B787-9 (0–40%) -> A350-900 (36–64%) -> B777-300ER (60–100%)
  const b787Opacity = useTransform(scrollYProgress, [0, 0.34, 0.42], [1, 1, 0]);
  const a350Opacity = useTransform(scrollYProgress, [0.34, 0.42, 0.58, 0.66], [0, 1, 1, 0]);
  const b777Opacity = useTransform(scrollYProgress, [0.58, 0.66, 1], [0, 1, 1]);

  // Multi-speed cloud cutouts
  const cloudBackX = useTransform(scrollYProgress, [0, 1], ['14%', '-50%']);
  const cloudFrontX = useTransform(scrollYProgress, [0, 1], ['48%', '-85%']);
  const ptrCloudX = useTransform(mouseX, [-1, 1], [-34, 34]);

  const activeIdx = Math.min(STOPS.length - 1, Math.floor((pct / 100) * STOPS.length));
  const activeStop = STOPS[activeIdx];
  const altitudeFL = Math.round(Math.sin(Math.min(1, pct / 100) * Math.PI) * 410);
  const progressWidth = useTransform(scrollYProgress, [0, 1], ['0%', '100%']);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bharat Airlines layered world flight experience"
      onMouseMove={(e) => {
        const nx = (e.clientX / window.innerWidth) * 2 - 1;
        const ny = (e.clientY / window.innerHeight) * 2 - 1;
        rawMouseX.set(nx);
        rawMouseY.set(ny);
      }}
      style={{ position: 'fixed', inset: 0, zIndex: 9500, background: '#120C16', color: '#FFFFFF' }}
    >
      {/* Top minimal header */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9600, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 28px', background: 'linear-gradient(180deg, rgba(16,10,20,0.58) 0%, rgba(16,10,20,0) 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <span className="brand-hindi" style={{ fontSize: 26, color: '#E8CFA0', lineHeight: 1 }}>भारत</span>
          <span style={{ fontSize: 10, letterSpacing: '0.28em', fontWeight: 700, color: '#E8CFA0' }}>{activeStop.aircraftLabel}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div className="hide-mobile" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.16em', color: '#E8CFA0', background: 'rgba(18,12,22,0.56)', padding: '6px 14px', borderRadius: 999, border: '1px solid rgba(232,207,160,0.35)' }}>
            FL {String(altitudeFL).padStart(3, '0')} · {activeStop.distanceKm.toLocaleString('en-IN')} KM · MACH 0.85
          </div>
          <button type="button" onClick={onBookNow} style={{ background: 'none', border: 'none', color: '#E8CFA0', fontSize: 12, fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}>
            Skip to Booking
          </button>
          <button type="button" onClick={onClose} aria-label="Close world journey" style={{ background: 'rgba(18,12,22,0.56)', color: '#FFFFFF', border: '1px solid rgba(232,207,160,0.45)', borderRadius: 999, padding: 8, cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Bottom route strip */}
      <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 9600, padding: '14px 28px 18px', background: 'linear-gradient(0deg, rgba(16,10,20,0.74) 0%, rgba(16,10,20,0) 100%)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, letterSpacing: '0.18em', fontWeight: 700, marginBottom: 8 }}>
          <div style={{ display: 'flex', gap: 14 }}>
            {STOPS.map((s, i) => (
              <span key={s.id} style={{ color: i === activeIdx ? '#E8CFA0' : 'rgba(255,255,255,0.45)' }}>{s.iata}</span>
            ))}
          </div>
          <span style={{ color: '#E8CFA0' }}>
            {pct >= 94 ? 'TOUCHING DOWN INTO LIVE BOOKING…' : '↓ SCROLL & MOVE CURSOR FOR DEPTH'}
          </span>
        </div>
        <div style={{ height: 3, borderRadius: 999, background: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
          <motion.div style={{ height: '100%', width: progressWidth, background: 'linear-gradient(90deg, #9E7C3B, #E8CFA0, #FFFFFF)' }} />
        </div>
      </div>

      {/* 580vh Scroll Driver */}
      <div ref={scrollerRef} style={{ position: 'absolute', inset: 0, overflowY: 'auto', overflowX: 'hidden' }}>
        <div style={{ height: '580vh', position: 'relative' }}>
          <div style={{ position: 'sticky', top: 0, height: '100vh', width: '100%', overflow: 'hidden' }}>
            {/* Planes 0, 1, 2 & 5: Sky, Mist, Echo & True Isolated Landmark Cutouts */}
            {STOPS.map((stop) => (
              <LandmarkLayer key={stop.id} stop={stop} progress={scrollYProgress} mouseX={mouseX} mouseY={mouseY} />
            ))}

            {/* Plane 3: Back volumetric cloud cutouts (behind plane & monument) */}
            <motion.div style={{ position: 'absolute', top: '16vh', left: '10%', x: cloudBackX, zIndex: 3, pointerEvents: 'none' }}>
              <CloudCutout width={380} tint="#F8F1E7" opacity={0.55} blur={1} />
            </motion.div>

            {/* Plane 4: Model-Swapping Aircraft Cutouts (B787-9 -> A350-900 -> B777-300ER) + Twin Smoke Trails */}
            <motion.div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                x: planeX,
                y: planeY,
                translateX: ptrPlaneX,
                translateY: ptrPlaneY,
                rotate: planeRotate,
                scale: planeScale,
                zIndex: 4,
                display: 'flex',
                alignItems: 'center',
                pointerEvents: 'none',
              }}
            >
              {/* Twin volumetric jet contrail smoke plumes */}
              <div style={{ position: 'relative', width: 240, height: 64, marginRight: -92 }} aria-hidden="true">
                <div style={{ position: 'absolute', right: 0, top: '42%', width: '100%', height: 20, borderRadius: 999, background: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,248,238,0.45) 55%, rgba(255,255,255,0.88) 100%)', filter: 'blur(7px)' }} />
                <div style={{ position: 'absolute', right: 16, top: '62%', width: '84%', height: 12, borderRadius: 999, background: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(232,207,160,0.3) 60%, rgba(255,255,255,0.72) 100%)', filter: 'blur(5px)' }} />
              </div>

              <div style={{ position: 'relative', width: 'min(42vw, 480px)', aspectRatio: '3.6 / 1' }}>
                <motion.img
                  src="/experience/b787_livery_cutout.png"
                  alt="Bharat Airlines Boeing 787-9 Dreamliner"
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', opacity: b787Opacity, filter: 'drop-shadow(0 28px 34px rgba(10,4,16,0.55))' }}
                />
                <motion.img
                  src="/experience/a350_900_cutout.png"
                  alt="Bharat Airlines Airbus A350-900"
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', opacity: a350Opacity, filter: 'drop-shadow(0 28px 34px rgba(10,4,16,0.55))' }}
                />
                <motion.img
                  src="/experience/b777_300er_cutout.png"
                  alt="Bharat Airlines Boeing 777-300ER"
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', opacity: b777Opacity, filter: 'drop-shadow(0 28px 34px rgba(10,4,16,0.55))' }}
                />
              </div>
            </motion.div>

            {/* Plane 6: Foreground blurred cloud cutouts passing directly IN FRONT of aircraft & monuments */}
            <motion.div style={{ position: 'absolute', top: '46vh', left: '44%', x: cloudFrontX, translateX: ptrCloudX, zIndex: 8, pointerEvents: 'none' }}>
              <CloudCutout width={440} tint="#FFF8F0" opacity={0.42} blur={3} />
            </motion.div>

            {/* Auto-arrival seamless fade into live Booking */}
            {pct >= 96 && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.45 }}
                style={{ position: 'absolute', inset: 0, background: '#F8F7F4', zIndex: 30, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 12, color: '#2C1233' }}
              >
                <Plane size={34} color="#9E7C3B" />
                <h2 style={{ fontSize: 34 }}>Arriving at Live Flight Booking…</h2>
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
