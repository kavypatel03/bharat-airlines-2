import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { X, Sparkles, Compass, Play, Camera, ChevronLeft, ChevronRight } from 'lucide-react';
import { DreamlinerCabinScene, MOOD_PRESETS, type MoodKey } from './DreamlinerCabinScene';

interface CameraPreset {
  name: string;
  subtitle: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

function lookAngles(from: [number, number, number], to: [number, number, number]): { yaw: number; pitch: number } {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

function makePreset(
  name: string,
  subtitle: string,
  from: [number, number, number],
  to: [number, number, number]
): CameraPreset {
  const { yaw, pitch } = lookAngles(from, to);
  return { name, subtitle, x: from[0], y: from[1], z: from[2], yaw, pitch };
}

const STOPS: CameraPreset[] = [
  makePreset('Royal Business', '1-2-1 Suites · Nose Front', [5.25, 1.48, 0.68], [3.15, 0.90, 1.52]),
  makePreset('Premium Economy', '2-2-2 Layout · 42.5" Pitch', [10.45, 1.48, 0.98], [12.65, 0.84, 0.25]),
  makePreset('Flagship Economy', '3-3-3 · 34" Pitch', [22.45, 1.46, 0.98], [18.25, 0.98, 1.15]),
  makePreset('Class Dividers', 'Emerald Curtain & Arch', [11.95, 1.50, 1.02], [9.95, 1.26, 0.68]),
];

interface RigTarget {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  instant: boolean;
}

/**
 * Silky 120Hz mobile-friendly camera rig:
 * Uses real clientX/clientY deltas (fixes broken movementX on iOS/Android!) + smooth inertia damping.
 */
function CabinCameraRig({ target }: { target: React.RefObject<RigTarget> }) {
  const { camera, gl } = useThree();
  const look = useRef({ yaw: STOPS[0].yaw, pitch: STOPS[0].pitch, targetYaw: STOPS[0].yaw, targetPitch: STOPS[0].pitch });

  useEffect(() => {
    const el = gl.domElement;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const down = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      el.setPointerCapture(e.pointerId);
    };
    const up = () => {
      dragging = false;
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      look.current.targetYaw -= dx * 0.0046;
      look.current.targetPitch = Math.max(-0.72, Math.min(0.62, look.current.targetPitch - dy * 0.0042));
    };
    const step = (d: number) => {
      const dirX = -Math.sin(look.current.targetYaw);
      target.current.x = Math.max(0.9, Math.min(25.1, target.current.x + dirX * d));
    };
    const wheel = (e: WheelEvent) => step(e.deltaY < 0 ? 0.72 : -0.72);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') step(0.95);
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') step(-0.95);
    };

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointermove', move);
    el.addEventListener('wheel', wheel, { passive: true });
    window.addEventListener('keydown', key);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
    };
  }, [gl, target]);

  useFrame((_, dt) => {
    const t = target.current;
    const clampedDt = Math.min(dt, 0.05);
    const smooth = 1 - Math.exp(-10 * clampedDt);
    if (t.instant) {
      camera.position.set(t.x, t.y, t.z);
      look.current.yaw = t.yaw;
      look.current.pitch = t.pitch;
      look.current.targetYaw = t.yaw;
      look.current.targetPitch = t.pitch;
      t.instant = false;
    } else {
      camera.position.x += (t.x - camera.position.x) * smooth;
      camera.position.y += (t.y - camera.position.y) * smooth;
      camera.position.z += (t.z - camera.position.z) * smooth;
      look.current.yaw += (look.current.targetYaw - look.current.yaw) * smooth;
      look.current.pitch += (look.current.targetPitch - look.current.pitch) * smooth;
    }
    camera.rotation.order = 'YXZ';
    camera.rotation.set(look.current.pitch, look.current.yaw, 0);
  });

  return null;
}

export function CabinTourModal({ onClose }: { onClose: () => void }) {
  const isMobile = typeof window !== 'undefined' && (window.innerWidth <= 768 || navigator.maxTouchPoints > 0);
  const target = useRef<RigTarget>({
    x: STOPS[0].x,
    y: STOPS[0].y,
    z: STOPS[0].z,
    yaw: STOPS[0].yaw,
    pitch: STOPS[0].pitch,
    instant: true,
  });
  const [active, setActive] = useState(0);
  const [mood, setMood] = useState<MoodKey>('BOARDING');
  const [showCycles, setShowCycles] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showCycles) setShowCycles(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, showCycles]);

  const jumpTo = (i: number) => {
    const s = STOPS[i];
    setShowCycles(false);
    target.current = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, instant: false };
    setActive(i);
  };

  const walkAisle = (delta: number) => {
    target.current.x = Math.max(0.9, Math.min(25.1, target.current.x + delta));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Boeing 787-9 Dreamliner 3D cabin tour"
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: '#0e2824' }}
    >
      {/* Direct native WebGL + ACES Filmic (ZERO EffectComposer multi-pass lag -> 120fps ready on mobile!) */}
      <Canvas
        shadows={!isMobile}
        dpr={isMobile ? [1, 1.5] : [1, 2]}
        camera={{ fov: isMobile ? 64 : 56, near: 0.1, far: 58, position: [STOPS[0].x, STOPS[0].y, STOPS[0].z] }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: MOOD_PRESETS[mood].exposure,
        }}
        style={{ touchAction: 'none' }}
      >
        <Environment resolution={isMobile ? 128 : 256} frames={1} environmentIntensity={mood === 'NIGHT' ? 0.55 : 0.88}>
          <Lightformer form="rect" intensity={2.2} position={[0, 7, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[24, 6, 1]} color="#fffaf2" />
          <Lightformer form="circle" intensity={mood === 'SUNSET' ? 3.5 : 1.8} position={[0, 2, 11]} rotation={[0, Math.PI, 0]} scale={7} color={mood === 'SUNSET' ? '#ffd09c' : '#e8f3ff'} />
          <Lightformer form="rect" intensity={1.3} position={[0, 2.5, -10]} rotation={[0, 0, 0]} scale={[18, 4, 1]} color={mood === 'NIGHT' ? '#1e3358' : '#dceaff'} />
        </Environment>

        <DreamlinerCabinScene mood={mood} isMobile={isMobile} />
        <CabinCameraRig target={target} />
      </Canvas>

      {/* Studio Ray-Traced Render Overlay */}
      {showCycles && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(10, 22, 20, 0.94)',
            display: 'grid',
            placeItems: 'center',
            padding: '76px 20px 120px',
            zIndex: 20,
          }}
        >
          <div style={{ maxWidth: 'min(92vw, 1120px)', display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#f8f6f0', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ fontSize: 13 }}>Studio Ray-Traced Render · Boeing 787-9 Dreamliner</strong>
              <button
                type="button"
                onClick={() => setShowCycles(false)}
                style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #c8a96a', background: 'transparent', color: '#f8f6f0', cursor: 'pointer', fontSize: 12 }}
              >
                Back to Live 3D Tour
              </button>
            </div>
            <img
              src="/renders/cycles_business.png"
              alt="Studio ray-traced render of Bharat Airlines Boeing 787-9 cabin"
              style={{ width: '100%', borderRadius: 12, border: '1px solid rgba(200,169,106,0.45)', display: 'block' }}
            />
          </div>
        </div>
      )}

      {/* Top Bar */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          right: 12,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 10,
          pointerEvents: 'none',
          zIndex: 30,
        }}
      >
        <div
          style={{
            pointerEvents: 'auto',
            padding: '8px 14px',
            borderRadius: 12,
            background: 'rgba(10, 46, 42, 0.88)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(200, 169, 106, 0.5)',
            color: '#f9f8f4',
            maxWidth: 'calc(100vw - 120px)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Compass size={14} color="#e5c57f" />
            <strong style={{ fontSize: 13, letterSpacing: '0.01em' }}>Boeing 787-9 · Smooth 3D Cabin Tour</strong>
          </div>
          <div style={{ fontSize: 11, color: '#cfe0dc', marginTop: 2, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span>{STOPS[active].name} · {STOPS[active].subtitle}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#e5c57f' }}>
              <Play size={9} fill="#e5c57f" /> Live IFE
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, pointerEvents: 'auto' }}>
          <button
            type="button"
            onClick={() => setShowCycles((v) => !v)}
            className="hide-mobile"
            style={{
              height: 38,
              padding: '0 12px',
              borderRadius: 10,
              border: '1px solid rgba(200, 169, 106, 0.55)',
              background: showCycles ? '#c8a96a' : 'rgba(10, 46, 42, 0.88)',
              color: showCycles ? '#0a2e2a' : '#f9f8f4',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Camera size={14} /> Studio Still
          </button>
          <button
            type="button"
            aria-label="Close cabin tour"
            onClick={onClose}
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              border: '1px solid rgba(200, 169, 106, 0.6)',
              background: 'rgba(10, 46, 42, 0.9)',
              color: '#f9f8f4',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Bottom Controls Dock (zero clipping at 390px mobile!) */}
      <div
        style={{
          position: 'absolute',
          bottom: 12,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 'min(96vw, 880px)',
          boxSizing: 'border-box',
          padding: '10px 12px',
          borderRadius: 14,
          background: 'rgba(10, 46, 42, 0.92)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(200, 169, 106, 0.45)',
          display: 'grid',
          gap: 8,
          color: '#f9f8f4',
          zIndex: 30,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between', alignItems: 'center', minWidth: 0 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, minWidth: 0 }}>
            {STOPS.map((s, i) => (
              <button
                key={s.name}
                type="button"
                onClick={() => jumpTo(i)}
                style={{
                  padding: '6px 9px',
                  borderRadius: 8,
                  border: i === active ? '1px solid #e5c57f' : '1px solid rgba(255,255,255,0.2)',
                  background: i === active ? '#c8a96a' : 'rgba(255,255,255,0.08)',
                  color: i === active ? '#0a2e2a' : '#f9f8f4',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {s.name}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', minWidth: 0 }}>
            <button
              type="button"
              onClick={() => walkAisle(-1.6)}
              aria-label="Walk forward"
              style={{ width: 28, height: 28, borderRadius: 7, border: '1px solid rgba(200,169,106,0.45)', background: 'rgba(255,255,255,0.08)', color: '#f9f8f4', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => walkAisle(1.6)}
              aria-label="Walk aft"
              style={{ width: 28, height: 28, borderRadius: 7, border: '1px solid rgba(200,169,106,0.45)', background: 'rgba(255,255,255,0.08)', color: '#f9f8f4', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
            >
              <ChevronRight size={14} />
            </button>
            <Sparkles size={12} color="#e5c57f" style={{ marginLeft: 2 }} />
            {(Object.keys(MOOD_PRESETS) as MoodKey[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMood(m)}
                style={{
                  padding: '5px 8px',
                  borderRadius: 7,
                  border: mood === m ? '1px solid #e5c57f' : '1px solid rgba(255,255,255,0.18)',
                  background: mood === m ? 'rgba(200,169,106,0.22)' : 'transparent',
                  color: mood === m ? '#f5dfaa' : '#cfe0dc',
                  fontSize: 10.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {MOOD_PRESETS[m].label}
              </button>
            ))}
          </div>
        </div>
        <p className="hide-mobile" style={{ margin: 0, textAlign: 'center', fontSize: 10.5, color: '#b5ccc6' }}>
          Swipe or drag to look around · Use ‹ / › or scroll to walk the aisle · Esc to close
        </p>
      </div>
    </div>
  );
}
