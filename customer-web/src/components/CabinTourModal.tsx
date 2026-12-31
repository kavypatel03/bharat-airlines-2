import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { X, Sparkles, Compass, Play, Camera } from 'lucide-react';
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
  makePreset('Royal Business', '1-2-1 Open Suites · Nose Front', [4.66, 1.44, 0.92], [3.35, 0.88, 1.98]),
  makePreset('Premium Economy', '2-2-2 Layout · 42.5" Pitch', [10.22, 1.44, 0.98], [12.45, 0.80, 0.15]),
  makePreset('Flagship Economy', '3-3-3 · 34" Pitch & Live AD', [22.45, 1.42, 1.02], [18.25, 0.98, 1.30]),
  makePreset('Class Dividers', 'Curtained Arch & Full Walk', [12.15, 1.40, 0.96], [9.95, 1.12, 0.18]),
];

const ColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTint: { value: new THREE.Color('#fff3e4') },
    uSat: { value: 1.06 },
    uContrast: { value: 1.07 },
    uVignette: { value: 0.24 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 uTint;
    uniform float uSat;
    uniform float uContrast;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;
      col = (col - 0.5) * uContrast + 0.5;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSat);
      col *= uTint;
      vec2 d = vUv - 0.5;
      float vig = 1.0 - dot(d, d) * uVignette * 2.0;
      col *= clamp(vig, 0.65, 1.0);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};

/**
 * Film-grade post-processing pipeline: RenderPass -> Soft Bloom -> Filmic Color Grading & Vignette -> OutputPass (ACES)
 */
function PostFxComposer({ mood }: { mood: MoodKey }) {
  const { gl, scene, camera, size } = useThree();
  const preset = MOOD_PRESETS[mood];

  const pipeline = useMemo(() => {
    const composer = new EffectComposer(gl);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(size.width, size.height), preset.bloomStrength, 0.55, 0.88);
    composer.addPass(bloom);
    const grade = new ShaderPass(ColorGradeShader);
    composer.addPass(grade);
    composer.addPass(new OutputPass());
    return { composer, bloom, grade };
  }, [gl, scene, camera]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    pipeline.composer.setSize(size.width, size.height);
    pipeline.bloom.setSize(size.width, size.height);
  }, [pipeline, size]);

  useEffect(() => {
    pipeline.bloom.strength = preset.bloomStrength;
    pipeline.grade.uniforms.uTint.value.set(preset.gradeTint);
    pipeline.grade.uniforms.uSat.value = preset.gradeSat;
    pipeline.grade.uniforms.uContrast.value = preset.gradeContrast;
    gl.toneMappingExposure = preset.exposure;
  }, [pipeline, preset, gl]);

  useEffect(() => () => {
    pipeline.composer.dispose();
  }, [pipeline]);

  useFrame(() => {
    pipeline.composer.render();
  }, 1);

  return null;
}

interface RigTarget {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  instant: boolean;
}

function CabinCameraRig({ target }: { target: React.RefObject<RigTarget> }) {
  const { camera, gl } = useThree();
  const look = useRef({ yaw: STOPS[0].yaw, pitch: STOPS[0].pitch });

  useEffect(() => {
    const el = gl.domElement;
    let drag = false;
    const down = (e: PointerEvent) => {
      drag = true;
      el.setPointerCapture(e.pointerId);
    };
    const up = () => {
      drag = false;
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      look.current.yaw -= e.movementX * 0.004;
      look.current.pitch = Math.max(-0.75, Math.min(0.65, look.current.pitch - e.movementY * 0.004));
    };
    const step = (d: number) => {
      const dirX = -Math.sin(look.current.yaw);
      target.current.x = Math.max(0.8, Math.min(25.1, target.current.x + dirX * d));
    };
    const wheel = (e: WheelEvent) => step(e.deltaY < 0 ? 0.65 : -0.65);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') step(0.85);
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') step(-0.85);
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
    if (t.instant) {
      camera.position.set(t.x, t.y, t.z);
      look.current.yaw = t.yaw;
      look.current.pitch = t.pitch;
      t.instant = false;
    } else {
      const alpha = Math.min(1, dt * 8);
      camera.position.x += (t.x - camera.position.x) * alpha;
      camera.position.y += (t.y - camera.position.y) * alpha;
      camera.position.z += (t.z - camera.position.z) * alpha;
    }
    camera.rotation.order = 'YXZ';
    camera.rotation.set(look.current.pitch, look.current.yaw, 0);
  });

  return null;
}

export function CabinTourModal({ onClose }: { onClose: () => void }) {
  const target = useRef<RigTarget>({
    x: STOPS[0].x,
    y: STOPS[0].y,
    z: STOPS[0].z,
    yaw: STOPS[0].yaw,
    pitch: STOPS[0].pitch,
    instant: true,
  });
  const [active, setActive] = useState(0);
  const [mood, setMood] = useState<MoodKey>('SUNSET');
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
    target.current = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, instant: true };
    setActive(i);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Boeing 787-9 Dreamliner 3D cabin tour"
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: '#141a24' }}
    >
      <Canvas
        shadows="percentage"
        dpr={[1, 2]}
        camera={{ fov: 56, near: 0.08, far: 60, position: [STOPS[0].x, STOPS[0].y, STOPS[0].z] }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: MOOD_PRESETS[mood].exposure,
        }}
        style={{ touchAction: 'none' }}
      >
        {/* Multi-zone procedural HDRI Sky & Studio Reflections (zero external downloads!) */}
        <Environment resolution={512} frames={1} environmentIntensity={mood === 'NIGHT' ? 0.55 : 0.92}>
          {/* Zenith sky dome */}
          <Lightformer form="ring" intensity={mood === 'NIGHT' ? 0.8 : 2.2} position={[0, 10, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[26, 26, 1]} color={mood === 'NIGHT' ? '#2c4f82' : '#d8e8ff'} />
          {/* Overhead cabin cove specular strip */}
          <Lightformer form="rect" intensity={2.6} position={[0, 6, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[24, 5, 1]} color="#fff5e4" />
          {/* Golden sunset horizon key card */}
          <Lightformer form="circle" intensity={mood === 'SUNSET' ? 4.5 : 2.0} position={[0, 2, 11]} rotation={[0, Math.PI, 0]} scale={7} color={mood === 'SUNSET' ? '#ffc27e' : '#e6f2ff'} />
          {/* Cool fill sky from opposite windows */}
          <Lightformer form="rect" intensity={1.4} position={[0, 2.5, -10]} rotation={[0, 0, 0]} scale={[18, 4, 1]} color={mood === 'NIGHT' ? '#1e3358' : '#cfe3ff'} />
          {/* Warm floor bounce */}
          <Lightformer form="rect" intensity={0.75} position={[0, -5, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[22, 8, 1]} color="#6c635c" />
        </Environment>

        <DreamlinerCabinScene mood={mood} />
        <CabinCameraRig target={target} />
        <PostFxComposer mood={mood} />
      </Canvas>

      {/* Blender 5.3.1 Cycles Rendered Still Overlay */}
      {showCycles && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(10, 14, 22, 0.94)',
            display: 'grid',
            placeItems: 'center',
            padding: '76px 24px 116px',
            zIndex: 20,
          }}
        >
          <div style={{ maxWidth: 'min(92vw, 1180px)', display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#f5efe2' }}>
              <strong>Blender 5.3.1 Cycles Ray-Traced Render (`Bharat_Airlines_7880_Ultra_Rendered.blend` · AgX + HDR Sky)</strong>
              <button type="button" onClick={() => setShowCycles(false)} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #c9a86a', background: 'transparent', color: '#f5efe2', cursor: 'pointer' }}>
                Back to Live 3D Tour
              </button>
            </div>
            <img
              src="/renders/cycles_business.png"
              alt="Blender Cycles ray-traced render of Bharat Airlines Boeing 787-9 cabin"
              style={{ width: '100%', borderRadius: 12, border: '1px solid rgba(200,169,106,0.45)', display: 'block' }}
            />
          </div>
        </div>
      )}

      {/* Top Bar */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          left: 16,
          right: 16,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 12,
          pointerEvents: 'none',
          zIndex: 30,
        }}
      >
        <div
          style={{
            pointerEvents: 'auto',
            padding: '10px 16px',
            borderRadius: 12,
            background: 'rgba(14, 20, 30, 0.84)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(210, 174, 122, 0.45)',
            color: '#f7f1e6',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Compass size={15} color="#d2b06f" />
            <strong style={{ fontSize: 14, letterSpacing: '0.02em' }}>Boeing 787-9 Dreamliner · PBR Rendered (1-2-1 · 2-2-2 · 3-3-3)</strong>
          </div>
          <div style={{ fontSize: 11.5, color: '#bcc6d4', marginTop: 2, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>{STOPS[active].name} · {STOPS[active].subtitle}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#e8c882' }}>
              <Play size={10} fill="#e8c882" /> Live AD · HDRI + Normal/Roughness/AO
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, pointerEvents: 'auto' }}>
          <button
            type="button"
            onClick={() => setShowCycles((v) => !v)}
            style={{
              height: 40,
              padding: '0 14px',
              borderRadius: 10,
              border: '1px solid rgba(210, 174, 122, 0.55)',
              background: showCycles ? '#c9a86a' : 'rgba(14, 20, 30, 0.86)',
              color: showCycles ? '#121822' : '#f7f1e6',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Camera size={14} /> Cycles Render
          </button>
          <button
            type="button"
            aria-label="Close cabin tour"
            onClick={onClose}
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              border: '1px solid rgba(200, 169, 106, 0.55)',
              background: 'rgba(14, 20, 30, 0.86)',
              color: '#f7f1e6',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Bottom Controls Dock */}
      <div
        style={{
          position: 'absolute',
          bottom: 18,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 'min(95vw, 880px)',
          padding: '12px 14px',
          borderRadius: 16,
          background: 'rgba(14, 20, 30, 0.86)',
          backdropFilter: 'blur(14px)',
          border: '1px solid rgba(200, 169, 106, 0.42)',
          display: 'grid',
          gap: 10,
          color: '#f7f1e6',
          zIndex: 30,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {STOPS.map((s, i) => (
              <button
                key={s.name}
                type="button"
                onClick={() => jumpTo(i)}
                style={{
                  padding: '8px 13px',
                  borderRadius: 9,
                  border: i === active ? '1px solid #d2b06f' : '1px solid rgba(255,255,255,0.18)',
                  background: i === active ? '#c9a86a' : 'rgba(255,255,255,0.06)',
                  color: i === active ? '#121822' : '#f7f1e6',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {s.name}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <Sparkles size={13} color="#e8c882" />
            {(Object.keys(MOOD_PRESETS) as MoodKey[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMood(m)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: mood === m ? '1px solid #8cc4f5' : '1px solid rgba(255,255,255,0.16)',
                  background: mood === m ? 'rgba(140,196,245,0.22)' : 'transparent',
                  color: mood === m ? '#cfe7ff' : '#d5dce4',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {MOOD_PRESETS[m].label}
              </button>
            ))}
          </div>
        </div>

        <p style={{ margin: 0, textAlign: 'center', fontSize: 11.5, color: '#a5b2c2' }}>
          Drag to look around · Scroll or press ↑/↓ (W/S) to walk down the aisle · Click Cycles Render for Blender ray-traced still
        </p>
      </div>
    </div>
  );
}
