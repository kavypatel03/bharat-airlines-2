import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import {
  MOOD_PRESETS,
  createAnimatedAdTexture,
  createSeatNumberTexture,
  createStaticCabinTextures,
  createWindowSkyTexture,
  type MoodKey,
  type StaticCabinTextures,
} from './cabinTextures';
import { createSharedCabinGeometries, type SharedCabinGeometries } from './cabinGeometry';

export { MOOD_PRESETS, type MoodKey };

// Real Boeing 787-9 Dreamliner physical interior measurements (meters)
// NOSE / COCKPIT = -X (x = 0)  --->  TAIL = +X (x = 26.0)
// EVERY seat faces the NOSE (-X) via rotation.y = -Math.PI / 2 (local +Z -> -X, local +X -> +Z!)
const CABIN_LENGTH = 26.0;
const HALF_WIDTH = 2.745; // 5.49 m real interior width
const WALL_CENTER_Y = 1.05;
const WALL_RADIUS_Y = 1.94;
const WINDOW_CENTER_Y = 1.38;

function FuselageArchitecture({
  tex,
  windowSky,
  geos,
  moodPreset,
  mood,
}: {
  tex: StaticCabinTextures;
  windowSky: THREE.CanvasTexture;
  geos: SharedCabinGeometries;
  moodPreset: (typeof MOOD_PRESETS)[MoodKey];
  mood: MoodKey;
}) {
  const wallGeo = useMemo(() => {
    const pts: Array<[number, number]> = [];
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const theta = -0.19 * Math.PI + (i / steps) * (1.38 * Math.PI);
      const z = Math.cos(theta) * HALF_WIDTH;
      const y = WALL_CENTER_Y + Math.sin(theta) * WALL_RADIUS_Y;
      if (y >= -0.02) pts.push([z, y]);
    }
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [z, y] = pts[i];
      const v = i / (pts.length - 1);
      positions.push(0, y, z, CABIN_LENGTH, y, z);
      uvs.push(0, v, 8, v);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }, []);

  const ceilingVaultGeo = useMemo(() => {
    const pts: Array<[number, number]> = [];
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const u = (i / steps) * 2 - 1;
      const z = u * 1.16;
      const y = 2.95 - u * u * 0.14;
      pts.push([z, y]);
    }
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      positions.push(0, pts[i][1], pts[i][0], CABIN_LENGTH, pts[i][1], pts[i][0]);
      uvs.push(0, i / (pts.length - 1), 10, i / (pts.length - 1));
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }, []);

  useEffect(() => () => {
    wallGeo.dispose();
    ceilingVaultGeo.dispose();
  }, [wallGeo, ceilingVaultGeo]);

  const windowXs = useMemo(() => {
    const xs: number[] = [];
    for (let x = 1.15; x <= CABIN_LENGTH - 1.15; x += 0.98) xs.push(x);
    return xs;
  }, []);

  const binXs = useMemo(() => {
    const xs: number[] = [];
    for (let x = 1.15; x <= CABIN_LENGTH - 1.15; x += 1.59) xs.push(x);
    return xs;
  }, []);

  const seamXs = useMemo(() => {
    const xs: number[] = [];
    for (let x = 1.5; x < CABIN_LENGTH - 0.5; x += 1.59) xs.push(x);
    return xs;
  }, []);

  return (
    <group>
      {/* Full PBR streaked indigo-slate Dreamliner carpet (normal + roughness + AO!) */}
      <mesh position={[CABIN_LENGTH / 2, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[CABIN_LENGTH, HALF_WIDTH * 2 + 0.3]} />
        <meshStandardMaterial
          map={tex.carpet.map}
          normalMap={tex.carpet.normalMap}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughnessMap={tex.carpet.roughnessMap}
          aoMap={tex.carpet.aoMap}
          aoMapIntensity={0.65}
          metalness={0.02}
        />
      </mesh>

      {/* Fast glossy beige-white marble threshold strips (ZERO extra reflector render passes -> 120fps mobile!) */}
      {[0.55, 9.95, 17.05].map((px) => (
        <mesh key={`refl-${px}`} position={[px, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.92, HALF_WIDTH * 2 - 0.4]} />
          <meshStandardMaterial color="#efe8db" roughness={0.14} metalness={0.18} />
        </mesh>
      ))}

      {/* Real aluminum seat-track floor rails */}
      {[-2.2, -1.62, -0.45, 0.45, 1.62, 2.2].map((rz) => (
        <mesh key={`rail-${rz}`} position={[CABIN_LENGTH / 2, 0.002, rz]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[CABIN_LENGTH - 1.2, 0.055]} />
          <meshStandardMaterial map={tex.floorTrack} roughness={0.38} metalness={0.78} />
        </mesh>
      ))}

      {/* Photoluminescent aisle guide strips */}
      {[-1.02, 1.02].map((az) => (
        <group key={`aisle-${az}`}>
          {[-0.28, 0.28].map((off) => (
            <mesh key={off} position={[CABIN_LENGTH / 2, 0.005, az + off]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[CABIN_LENGTH - 0.8, 0.015]} />
              <meshStandardMaterial
                color={moodPreset.accentLight}
                emissive={moodPreset.accentLight}
                emissiveIntensity={0.9}
                roughness={0.22}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* Crisp architectural white fuselage liner (fast Standard PBR for 120fps mobile!) */}
      <mesh geometry={wallGeo} receiveShadow>
        <meshStandardMaterial
          map={tex.wallLiner.map}
          normalMap={tex.wallLiner.normalMap}
          normalScale={new THREE.Vector2(0.32, 0.32)}
          roughnessMap={tex.wallLiner.roughnessMap}
          aoMap={tex.wallLiner.aoMap}
          aoMapIntensity={0.35}
          metalness={0.04}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Ribbed return-air dado kick-grilles */}
      {[-1, 1].map((side) => (
        <mesh
          key={`dado-${side}`}
          position={[CABIN_LENGTH / 2, 0.28, side * (HALF_WIDTH - 0.21)]}
          rotation={[side * -0.17, 0, 0]}
        >
          <boxGeometry args={[CABIN_LENGTH, 0.58, 0.04]} />
          <meshStandardMaterial map={tex.dadoLouver} roughness={0.48} metalness={0.3} />
        </mesh>
      ))}

      {/* Oversized recessed Boeing 787-9 electrochromic windows + soft sun-spill shafts */}
      {windowXs.map((wx, wi) =>
        [-1, 1].map((side) => {
          const zBay = side * (HALF_WIDTH - 0.145);
          const rotY = side > 0 ? Math.PI : 0;
          const tiltX = -0.17 * side;
          return (
            <group key={`win-${wx}-${side}`} position={[wx, WINDOW_CENTER_Y, zBay]} rotation={[tiltX, rotY, 0]}>
              <mesh geometry={geos.windowSurround} castShadow receiveShadow>
                <meshStandardMaterial color="#faf9f6" roughness={0.32} metalness={0.05} />
              </mesh>
              <mesh position={[0, 0, -0.042]}>
                <planeGeometry args={[0.34, 0.50]} />
                <meshBasicMaterial map={windowSky} toneMapped={false} />
              </mesh>
              {/* Soft sunlight spill glow entering cabin on every other starboard window during Sunset/Boarding */}
              {side === 1 && wi % 2 === 0 && mood !== 'NIGHT' && (
                <mesh position={[0, -0.12, 0.42]} rotation={[-0.36, 0, 0]}>
                  <planeGeometry args={[0.42, 0.92]} />
                  <meshBasicMaterial
                    color={mood === 'SUNSET' ? '#ffcf94' : '#e6f3ff'}
                    transparent
                    opacity={mood === 'SUNSET' ? 0.055 : 0.03}
                    blending={THREE.AdditiveBlending}
                    depthWrite={false}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              )}
            </group>
          );
        })
      )}

      {/* Sculpted curved sky-dome center ceiling vault */}
      <mesh geometry={ceilingVaultGeo}>
        <meshStandardMaterial
          color={moodPreset.ceiling}
          emissive={moodPreset.ceiling}
          emissiveIntensity={0.48}
          roughness={0.42}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Indirect LED cove mood lighting valances */}
      {[-1.12, 1.12].map((cz) => (
        <group key={`cove-${cz}`}>
          <mesh position={[CABIN_LENGTH / 2, 2.79, cz]}>
            <boxGeometry args={[CABIN_LENGTH - 0.4, 0.045, 0.14]} />
            <meshStandardMaterial
              color={moodPreset.cove}
              emissive={moodPreset.cove}
              emissiveIntensity={moodPreset.coveIntensity}
              roughness={0.22}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[CABIN_LENGTH / 2, 2.48, cz * 1.48]}>
            <boxGeometry args={[CABIN_LENGTH - 0.4, 0.03, 0.09]} />
            <meshStandardMaterial
              color={moodPreset.cove}
              emissive={moodPreset.cove}
              emissiveIntensity={moodPreset.coveIntensity * 0.72}
              roughness={0.25}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* Recessed PSU soffit strips */}
      {[-2.02, 0.0, 2.02].map((pz, idx) => (
        <mesh key={`psu-${idx}`} position={[CABIN_LENGTH / 2, 1.98 + (idx === 1 ? 0.24 : 0), pz]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[CABIN_LENGTH - 0.8, idx === 1 ? 0.44 : 0.34]} />
          <meshStandardMaterial map={tex.psuStrip} roughness={0.46} metalness={0.18} />
        </mesh>
      ))}

      {/* Segmented curved overhead pivot luggage bins (gloss satin clearcoat!) */}
      {binXs.map((bx) => (
        <group key={`binrow-${bx}`}>
          {[-1, 1].map((side) => (
            <group key={`sbin-${side}`} position={[bx, 2.34, side * 1.94]} rotation={[side * 0.28, 0, 0]}>
              <mesh geometry={geos.sideBin} castShadow receiveShadow>
                <meshStandardMaterial color="#faf9f6" roughness={0.28} metalness={0.08} />
              </mesh>
              <mesh position={[0, -0.21, side * -0.25]}>
                <boxGeometry args={[0.26, 0.025, 0.032]} />
                <meshStandardMaterial color="#a6a095" roughness={0.26} metalness={0.86} />
              </mesh>
              <mesh position={[0, -0.18, side * -0.42]}>
                <boxGeometry args={[1.44, 0.012, 0.014]} />
                <meshStandardMaterial color="#cf9f82" roughness={0.22} metalness={0.92} />
              </mesh>
            </group>
          ))}
          <group position={[bx, 2.50, 0]}>
            <mesh geometry={geos.centerBin} castShadow receiveShadow>
              <meshStandardMaterial color="#faf9f6" roughness={0.28} metalness={0.08} />
            </mesh>
            {[-1, 1].map((side) => (
              <group key={`clatch-${side}`}>
                <mesh position={[0, -0.17, side * 0.44]}>
                  <boxGeometry args={[0.26, 0.024, 0.032]} />
                  <meshStandardMaterial color="#a6a095" roughness={0.26} metalness={0.86} />
                </mesh>
                <mesh position={[0, -0.13, side * 0.68]}>
                  <boxGeometry args={[1.44, 0.012, 0.014]} />
                  <meshStandardMaterial color="#cf9f82" roughness={0.22} metalness={0.92} />
                </mesh>
              </group>
            ))}
          </group>
        </group>
      ))}

      {seamXs.map((sx) => (
        <mesh key={`seam-${sx}`} position={[sx, 2.91, 0]}>
          <boxGeometry args={[0.016, 0.016, 2.3]} />
          <meshStandardMaterial color="#d2ccc2" roughness={0.5} />
        </mesh>
      ))}

      {/* Warm White/Beige Marble & Royal Gold Branded Bulkheads */}
      <mesh position={[0.08, 1.48, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[HALF_WIDTH * 2.02, 3.04]} />
        <meshStandardMaterial map={tex.bulkhead} roughness={0.36} metalness={0.14} />
      </mesh>
      <mesh position={[CABIN_LENGTH - 0.08, 1.48, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[HALF_WIDTH * 2.02, 3.04]} />
        <meshStandardMaterial map={tex.bulkhead} roughness={0.36} metalness={0.14} />
      </mesh>
    </group>
  );
}

/**
 * Architectural Partitioned & Curtained Class Divider Arch
 * Balanced 25% White / 25% Beige / 25% Royal Gold / 25% Brand Deep Green!
 * Includes beveled portal columns, overhead header valance with recessed lighting,
 * bracketed royal-gold curtain rod with rings, double-pleated silk-velvet curtains,
 * and sculpted braided royal-gold tassel tiebacks.
 */
function CurtainedClassDivider({
  x,
  tex,
  geos,
}: {
  x: number;
  tex: StaticCabinTextures;
  geos: SharedCabinGeometries;
}) {
  return (
    <group position={[x, 0, 0]}>
      {/* Left, Right & Center Architectural White/Beige/Emerald Portal Walls */}
      {[-1.98, 0, 1.98].map((z) => (
        <group key={`part-${z}`} position={[0, 1.06, z]}>
          {/* Outer crisp white/beige architectural frame */}
          <mesh receiveShadow>
            <boxGeometry args={[0.14, 2.12, 1.36]} />
            <meshStandardMaterial color="#f5f1e8" roughness={0.34} metalness={0.06} />
          </mesh>
          {/* Detailed recessed emerald & gold jaali inset panel (both faces!) */}
          {[-0.073, 0.073].map((ox) => (
            <mesh key={ox} position={[ox, 0.02, 0]} rotation={[0, ox > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
              <planeGeometry args={[1.22, 1.94]} />
              <meshStandardMaterial
                map={tex.suiteFiligree}
                normalMap={tex.suiteFiligreeNormal}
                normalScale={new THREE.Vector2(0.7, 0.7)}
                roughness={0.38}
                metalness={0.28}
              />
            </mesh>
          ))}
          {/* Brushed royal-gold edge pilaster moldings */}
          {[-0.68, 0.68].map((off) => (
            <group key={off} position={[0, 0, off]}>
              <mesh>
                <boxGeometry args={[0.165, 2.12, 0.038]} />
                <meshStandardMaterial color="#c8a96a" roughness={0.24} metalness={0.88} />
              </mesh>
              <mesh position={[0, -0.98, 0]}>
                <boxGeometry args={[0.19, 0.16, 0.06]} />
                <meshStandardMaterial color="#c8a96a" roughness={0.22} metalness={0.9} />
              </mesh>
            </group>
          ))}
          {/* Base kick plinth in brand emerald */}
          <mesh position={[0, -1.0, 0]}>
            <boxGeometry args={[0.155, 0.12, 1.38]} />
            <meshStandardMaterial color="#0e3d37" roughness={0.42} metalness={0.18} />
          </mesh>
        </group>
      ))}

      {/* Sculpted Continuous Header Valance Arch across BOTH aisles with subtle gold LED cove */}
      <group position={[0, 2.16, 0]}>
        <mesh>
          <boxGeometry args={[0.18, 0.16, 5.18]} />
          <meshStandardMaterial color="#f5f1e8" roughness={0.32} metalness={0.08} />
        </mesh>
        <mesh position={[0, -0.075, 0]}>
          <boxGeometry args={[0.20, 0.026, 5.2]} />
          <meshStandardMaterial color="#c8a96a" roughness={0.2} metalness={0.9} />
        </mesh>
        <mesh position={[0, 0.075, 0]}>
          <boxGeometry args={[0.20, 0.024, 5.2]} />
          <meshStandardMaterial color="#c8a96a" roughness={0.2} metalness={0.9} />
        </mesh>
        {/* Soft recessed warm light under arch */}
        {[-0.99, 0.99].map((az) => (
          <mesh key={`archglow-${az}`} position={[0, -0.09, az]}>
            <boxGeometry args={[0.08, 0.012, 0.56]} />
            <meshBasicMaterial color="#ffe4b5" />
          </mesh>
        ))}
      </group>

      {/* Lush Double-Pleated Emerald Silk-Velvet Curtains with Bracketed Gold Rods, Rings & Tiebacks */}
      {[-0.99, 0.99].map((az) => (
        <group key={`curt-${az}`}>
          {/* Heavy Royal Gold Curtain Rod + Wall Brackets */}
          <mesh position={[0, 2.04, az]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.018, 0.018, 0.72, 10]} />
            <meshStandardMaterial color="#c8a96a" roughness={0.2} metalness={0.92} />
          </mesh>
          {[-0.31, 0.31].map((bz) => (
            <mesh key={`br-${bz}`} position={[0, 2.06, az + bz]}>
              <sphereGeometry args={[0.026, 8, 8]} />
              <meshStandardMaterial color="#c8a96a" roughness={0.2} metalness={0.92} />
            </mesh>
          ))}
          {/* Curtain carrier rings */}
          {[-0.26, -0.18, -0.10, -0.02, 0.06, 0.14, 0.22].map((rz) => (
            <mesh key={`rg-${rz}`} position={[0, 2.04, az + rz]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.026, 0.005, 6, 12]} />
              <meshStandardMaterial color="#d8b878" roughness={0.22} metalness={0.92} />
            </mesh>
          ))}

          {/* Gathered lush curtain panel + braided gold tieback rope & tassel */}
          <group
            position={[0.02, 1.02, az + (az > 0 ? 0.17 : -0.17)]}
            rotation={[0, az > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
          >
            <mesh geometry={geos.curtainPanel} receiveShadow>
              <meshStandardMaterial
                map={tex.curtainVelvet}
                roughness={0.78}
                metalness={0.08}
                side={THREE.DoubleSide}
              />
            </mesh>
            {/* Double-layered rear sheer lining for rich volumetric depth */}
            <mesh geometry={geos.curtainPanel} position={[0, 0, -0.035]} scale={[0.96, 0.99, 0.7]}>
              <meshStandardMaterial color="#eae2d2" roughness={0.85} side={THREE.DoubleSide} />
            </mesh>
            {/* Braided royal-gold tieback collar & hanging tassel */}
            <group position={[0.09, -0.22, 0.015]} rotation={[0, 0, 0.08]}>
              <mesh>
                <torusGeometry args={[0.108, 0.02, 8, 16, Math.PI]} />
                <meshStandardMaterial color="#d8b56c" roughness={0.22} metalness={0.9} />
              </mesh>
              <mesh position={[-0.09, -0.09, 0.02]}>
                <cylinderGeometry args={[0.012, 0.028, 0.14, 10]} />
                <meshStandardMaterial color="#c8a96a" roughness={0.32} metalness={0.82} />
              </mesh>
            </group>
          </group>
        </group>
      ))}
    </group>
  );
}

function SeatPlaque({
  label,
  position,
  rotation,
  scale = [0.16, 0.08],
}: {
  label: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale?: [number, number];
}) {
  const plaqueTex = useMemo(() => createSeatNumberTexture(label), [label]);
  useEffect(() => () => plaqueTex.dispose(), [plaqueTex]);
  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={scale} />
      <meshStandardMaterial map={plaqueTex} roughness={0.22} metalness={0.85} />
    </mesh>
  );
}

function HeadphonesProp({ position, geos }: { position: [number, number, number]; geos: SharedCabinGeometries }) {
  return (
    <group position={position} rotation={[0.55, 0.42, -0.18]} scale={0.78}>
      <mesh geometry={geos.hpBand} castShadow>
        <meshStandardMaterial color="#1f2329" roughness={0.34} metalness={0.48} />
      </mesh>
      {[-0.072, 0.072].map((hx) => (
        <group key={hx} position={[hx, -0.015, 0]} rotation={[0, 0, hx > 0 ? -0.18 : 0.18]}>
          <mesh rotation={[0, Math.PI / 2, 0]} castShadow>
            <cylinderGeometry args={[0.044, 0.04, 0.028, 20]} />
            <meshPhysicalMaterial color="#1c2026" roughness={0.24} clearcoat={0.55} metalness={0.55} />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]} position={[hx > 0 ? -0.015 : 0.015, 0, 0]}>
            <torusGeometry args={[0.032, 0.012, 10, 20]} />
            <meshStandardMaterial color="#2a2d33" roughness={0.62} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * OPEN SCULPTED EMIRATES / QATAR / ETIHAD ROYAL BUSINESS SUITE (1-2-1)
 * Warm champagne-ivory quilted Nappa leather, walnut marquetry, brushed bronze-taupe filigree,
 * emerald used ONLY as a subtle pillow/throw signature accent!
 */
function RoyalBusinessSuite({
  seatCode,
  position,
  geos,
  tex,
  adTexture,
  sideSign,
}: {
  seatCode: string;
  position: [number, number, number];
  geos: SharedCabinGeometries;
  tex: StaticCabinTextures;
  adTexture: THREE.CanvasTexture;
  sideSign: -1 | 1;
}) {
  return (
    <group position={position} rotation={[0, -Math.PI / 2, 0]}>
      <mesh position={[0, 0.065, 0.0]} castShadow receiveShadow>
        <boxGeometry args={[0.92, 0.13, 1.88]} />
        <meshStandardMaterial color="#3c342e" roughness={0.48} metalness={0.18} />
      </mesh>
      <mesh position={[0, 0.02, 0.0]}>
        <boxGeometry args={[0.935, 0.026, 1.9]} />
        <meshStandardMaterial color="#d2b06f" roughness={0.22} metalness={0.94} />
      </mesh>

      <mesh geometry={geos.bizCurvedShell} position={[0, 0.08, -0.92]} castShadow receiveShadow>
        <meshStandardMaterial
          map={tex.suiteFiligree}
          normalMap={tex.suiteFiligreeNormal}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughness={0.42}
          metalness={0.26}
        />
      </mesh>
      <mesh geometry={geos.bizSideRibbon} position={[-sideSign * 0.44, 0.08, 0]} scale={[1, 1.04, 1]} castShadow receiveShadow>
        <meshStandardMaterial color="#52463c" roughness={0.44} metalness={0.16} />
      </mesh>
      <mesh position={[-sideSign * 0.44, 1.24, -0.50]}>
        <boxGeometry args={[0.044, 0.018, 0.78]} />
        <meshStandardMaterial color="#d2b06f" roughness={0.2} metalness={0.94} />
      </mesh>

      <mesh geometry={geos.bizSideRibbon} position={[sideSign * 0.44, 0.08, 0]} scale={[1, 0.62, 1]} castShadow receiveShadow>
        <meshStandardMaterial
          map={tex.suiteFiligree}
          normalMap={tex.suiteFiligreeNormal}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughness={0.4}
          metalness={0.28}
        />
      </mesh>
      <SeatPlaque
        label={seatCode}
        position={[sideSign * 0.478, 0.72, -0.62]}
        rotation={[0, sideSign * (Math.PI / 2), 0]}
        scale={[0.17, 0.085]}
      />
      <mesh position={[sideSign * 0.474, 0.62, -0.46]}>
        <sphereGeometry args={[0.014, 10, 10]} />
        <meshStandardMaterial color="#ffd58e" emissive="#ffb85c" emissiveIntensity={1.8} toneMapped={false} />
      </mesh>

      <mesh geometry={geos.bizCurvedShell} position={[0, 0.08, 0.94]} scale={[1, 0.88, 0.8]} castShadow receiveShadow>
        <meshPhysicalMaterial color="#efe8db" roughness={0.34} clearcoat={0.32} metalness={0.08} />
      </mesh>
      <group position={[0, 0.88, 0.89]}>
        <mesh>
          <boxGeometry args={[0.64, 0.37, 0.02]} />
          <meshStandardMaterial color="#181b20" roughness={0.2} metalness={0.65} />
        </mesh>
        <mesh position={[0, 0, 0.012]}>
          <planeGeometry args={[0.68, 0.41]} />
          <meshStandardMaterial color="#ffd99a" emissive="#ffc46b" emissiveIntensity={0.8} transparent opacity={0.38} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, -0.012]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.60, 0.33]} />
          <meshPhysicalMaterial
            map={adTexture}
            emissiveMap={adTexture}
            emissive="#ffffff"
            emissiveIntensity={0.95}
            clearcoat={0.85}
            clearcoatRoughness={0.08}
            roughness={0.1}
          />
        </mesh>
      </group>

      {/* Glossy clearcoat walnut marquetry cocktail table + amber under-glow + crystal glass */}
      <mesh position={[-sideSign * 0.27, 0.62, 0.06]} castShadow receiveShadow>
        <boxGeometry args={[0.28, 0.05, 1.02]} />
        <meshPhysicalMaterial
          map={tex.walnut.map}
          normalMap={tex.walnut.normalMap}
          normalScale={new THREE.Vector2(0.65, 0.65)}
          roughnessMap={tex.walnut.roughnessMap}
          aoMap={tex.walnut.aoMap}
          clearcoat={0.88}
          clearcoatRoughness={0.12}
          metalness={0.1}
        />
      </mesh>
      <mesh position={[-sideSign * 0.27, 0.646, 0.06]}>
        <boxGeometry args={[0.292, 0.008, 1.03]} />
        <meshStandardMaterial color="#d2b06f" roughness={0.2} metalness={0.92} />
      </mesh>
      <mesh position={[-sideSign * 0.27, 0.59, 0.06]}>
        <boxGeometry args={[0.22, 0.01, 0.88]} />
        <meshStandardMaterial color="#ffcf82" emissive="#ffbe5c" emissiveIntensity={1.4} toneMapped={false} />
      </mesh>
      <mesh position={[-sideSign * 0.27, 0.72, 0.28]} castShadow>
        <cylinderGeometry args={[0.025, 0.018, 0.145, 20]} />
        <meshPhysicalMaterial color="#fffaf0" transparent opacity={0.48} roughness={0.04} ior={1.52} reflectivity={0.95} clearcoat={1} />
      </mesh>

      <group position={[-sideSign * 0.36, 0.96, -0.36]}>
        <mesh>
          <cylinderGeometry args={[0.032, 0.038, 0.13, 18]} />
          <meshStandardMaterial color="#d6b270" roughness={0.2} metalness={0.94} />
        </mesh>
        <mesh position={[0, -0.04, 0]}>
          <sphereGeometry args={[0.028, 14, 14]} />
          <meshStandardMaterial color="#fff2d2" emissive="#ffc97a" emissiveIntensity={2.4} toneMapped={false} />
        </mesh>
      </group>

      {/* Diamond-quilted champagne-ivory Nappa leather throne (normal + roughness + AO!) */}
      <mesh geometry={geos.bizCushion} position={[sideSign * 0.11, 0.44, -0.10]} castShadow receiveShadow>
        <meshPhysicalMaterial
          map={tex.bizLeather.map}
          normalMap={tex.bizLeather.normalMap}
          normalScale={new THREE.Vector2(1.15, 1.15)}
          roughnessMap={tex.bizLeather.roughnessMap}
          aoMap={tex.bizLeather.aoMap}
          aoMapIntensity={0.62}
          clearcoat={0.14}
          clearcoatRoughness={0.45}
        />
      </mesh>
      <group position={[sideSign * 0.11, 0.48, -0.46]} rotation={[-0.22, 0, 0]}>
        <mesh geometry={geos.bizBack} position={[0, 0.4, 0]} castShadow receiveShadow>
          <meshPhysicalMaterial
            map={tex.bizLeather.map}
            normalMap={tex.bizLeather.normalMap}
            normalScale={new THREE.Vector2(1.15, 1.15)}
            roughnessMap={tex.bizLeather.roughnessMap}
            aoMap={tex.bizLeather.aoMap}
            aoMapIntensity={0.62}
            clearcoat={0.14}
            clearcoatRoughness={0.45}
          />
        </mesh>
        <mesh geometry={geos.peHeadrest} position={[0, 0.72, 0.052]} scale={[1.16, 1.02, 1.0]} castShadow>
          <meshStandardMaterial
            map={tex.headrestLeather.map}
            normalMap={tex.headrestLeather.normalMap}
            roughnessMap={tex.headrestLeather.roughnessMap}
            aoMap={tex.headrestLeather.aoMap}
          />
        </mesh>
      </group>

      {/* Refined accent pillow (champagne gold, nestled flush against backrest!) + subtle emerald signature throw */}
      <mesh geometry={geos.bizPillow} position={[sideSign * 0.11, 0.61, -0.355]} rotation={[-0.22, 0, 0]} castShadow>
        <meshStandardMaterial color="#c8a96a" roughness={0.82} />
      </mesh>
      <mesh geometry={geos.blanketFold} position={[sideSign * 0.11, 0.53, 0.06]} scale={[1.3, 1.1, 1.2]} castShadow>
        <meshStandardMaterial color="#255a53" roughness={0.88} />
      </mesh>
      <mesh position={[sideSign * 0.11, 0.34, 0.64]} castShadow receiveShadow>
        <boxGeometry args={[0.5, 0.28, 0.38]} />
        <meshStandardMaterial
          map={tex.bizLeather.map}
          normalMap={tex.bizLeather.normalMap}
          roughnessMap={tex.bizLeather.roughnessMap}
          aoMap={tex.bizLeather.aoMap}
        />
      </mesh>
    </group>
  );
}

/**
 * SIGNATURE PREMIUM ECONOMY SEAT (2-2-2 Layout, EXACT reference photo palette & props!)
 */
function PremiumEconomySeat({
  seatCode,
  position,
  geos,
  tex,
  adTexture,
  lampSide,
  withProps = true,
  wingSides = [-0.29, 0.29],
}: {
  seatCode: string;
  position: [number, number, number];
  geos: SharedCabinGeometries;
  tex: StaticCabinTextures;
  adTexture: THREE.CanvasTexture;
  lampSide: -1 | 1;
  withProps?: boolean;
  wingSides?: number[];
}) {
  return (
    <group position={position} rotation={[0, -Math.PI / 2, 0]}>
      {[-0.2, 0.2].map((lx) => (
        <mesh key={lx} position={[lx, 0.2, -0.04]} castShadow receiveShadow>
          <boxGeometry args={[0.042, 0.4, 0.42]} />
          <meshStandardMaterial color="#2c313a" roughness={0.42} metalness={0.68} />
        </mesh>
      ))}
      <mesh position={[0, 0.02, -0.04]}>
        <boxGeometry args={[0.48, 0.032, 0.48]} />
        <meshStandardMaterial color="#1f242c" roughness={0.48} metalness={0.74} />
      </mesh>
      <mesh position={[0, 0.26, 0.24]} rotation={[0.42, 0, 0]} castShadow>
        <boxGeometry args={[0.49, 0.28, 0.048]} />
        <meshStandardMaterial
          map={tex.peFabric.map}
          normalMap={tex.peFabric.normalMap}
          roughnessMap={tex.peFabric.roughnessMap}
          aoMap={tex.peFabric.aoMap}
        />
      </mesh>
      <mesh geometry={geos.peCushion} position={[0, 0.43, 0.02]} castShadow receiveShadow>
        <meshStandardMaterial
          map={tex.peFabric.map}
          normalMap={tex.peFabric.normalMap}
          normalScale={new THREE.Vector2(0.9, 0.9)}
          roughnessMap={tex.peFabric.roughnessMap}
          aoMap={tex.peFabric.aoMap}
          aoMapIntensity={0.5}
        />
      </mesh>

      <group position={[0, 0.49, -0.19]} rotation={[-0.22, 0, 0]}>
        <mesh geometry={geos.peShell} position={[0, 0.39, -0.042]} castShadow receiveShadow>
          <meshPhysicalMaterial color="#ddd8d0" roughness={0.3} clearcoat={0.36} clearcoatRoughness={0.28} metalness={0.12} />
        </mesh>
        <mesh geometry={geos.peBack} position={[0, 0.39, 0.008]} castShadow receiveShadow>
          <meshStandardMaterial
            map={tex.peFabric.map}
            normalMap={tex.peFabric.normalMap}
            normalScale={new THREE.Vector2(0.95, 0.95)}
            roughnessMap={tex.peFabric.roughnessMap}
            aoMap={tex.peFabric.aoMap}
            aoMapIntensity={0.5}
          />
        </mesh>
        <mesh geometry={geos.peHeadrest} position={[0, 0.65, 0.056]} castShadow receiveShadow>
          <meshStandardMaterial
            map={tex.headrestLeather.map}
            normalMap={tex.headrestLeather.normalMap}
            roughnessMap={tex.headrestLeather.roughnessMap}
            aoMap={tex.headrestLeather.aoMap}
          />
        </mesh>
        <group position={[lampSide * 0.195, 0.67, 0.026]} rotation={[0, lampSide * 0.16, 0]}>
          <mesh geometry={geos.lampTube} castShadow>
            <meshStandardMaterial color="#d4a088" roughness={0.18} metalness={0.94} />
          </mesh>
          <group position={[0.036, -0.028, 0.095]} rotation={[Math.PI / 2.2, 0, 0]}>
            <mesh>
              <cylinderGeometry args={[0.011, 0.014, 0.036, 16]} />
              <meshStandardMaterial color="#c9957b" roughness={0.18} metalness={0.94} />
            </mesh>
            <mesh position={[0, -0.017, 0]}>
              <sphereGeometry args={[0.0085, 10, 10]} />
              <meshStandardMaterial color="#fff3d6" emissive="#ffd99a" emissiveIntensity={2.5} toneMapped={false} />
            </mesh>
          </group>
        </group>
        <SeatPlaque label={seatCode} position={[0.14, 0.68, -0.088]} rotation={[0, Math.PI, 0]} scale={[0.10, 0.048]} />
        <group position={[0, 0.48, -0.088]}>
          <mesh>
            <boxGeometry args={[0.37, 0.225, 0.016]} />
            <meshStandardMaterial color="#181b21" roughness={0.24} metalness={0.55} />
          </mesh>
          <mesh position={[0, 0, -0.009]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.34, 0.195]} />
            <meshPhysicalMaterial
              map={adTexture}
              emissiveMap={adTexture}
              emissive="#ffffff"
              emissiveIntensity={0.92}
              clearcoat={0.85}
              clearcoatRoughness={0.08}
            />
          </mesh>
        </group>
      </group>

      {wingSides.map((sx) => (
        <group key={sx} position={[sx, 0.04, 0.01]}>
          <mesh geometry={geos.peArmWing} castShadow receiveShadow>
            <meshPhysicalMaterial color="#ded9d1" roughness={0.28} clearcoat={0.38} metalness={0.14} />
          </mesh>
          <mesh position={[0, 0.61, 0.04]} castShadow>
            <boxGeometry args={[0.072, 0.036, 0.48]} />
            <meshStandardMaterial color="#3c3938" roughness={0.56} metalness={0.06} />
          </mesh>
          <mesh position={[sx > 0 ? 0.041 : -0.041, 0.31, 0.02]}>
            <boxGeometry args={[0.008, 0.022, 0.38]} />
            <meshStandardMaterial color="#d29a7d" roughness={0.18} metalness={0.94} />
          </mesh>
        </group>
      ))}

      <mesh geometry={geos.pePillow} position={[0, 0.62, -0.105]} rotation={[-0.22, 0.03, 0]} castShadow receiveShadow>
        <meshStandardMaterial map={tex.pillowFabric} roughness={0.88} />
      </mesh>

      {withProps && (
        <group>
          <mesh geometry={geos.blanketFold} position={[0.02, 0.51, 0.08]} rotation={[0, 0.08, 0]} castShadow receiveShadow>
            <meshStandardMaterial map={tex.blanketRib} roughness={0.9} />
          </mesh>
          <mesh geometry={geos.blanketFold} position={[0.01, 0.548, 0.07]} rotation={[0, -0.05, 0]} castShadow receiveShadow>
            <meshStandardMaterial color="#838b9c" map={tex.blanketRib} roughness={0.88} />
          </mesh>
          <mesh geometry={geos.amenityCase} position={[-0.08, 0.59, 0.08]} rotation={[0, 0.22, 0]} castShadow>
            <meshPhysicalMaterial color="#cab9a6" roughness={0.34} clearcoat={0.22} metalness={0.14} />
          </mesh>
          <HeadphonesProp position={[0.11, 0.62, 0.14]} geos={geos} />
        </group>
      )}
    </group>
  );
}

function PremiumEconomyConsole({ position, tex }: { position: [number, number, number]; tex: StaticCabinTextures }) {
  return (
    <group position={position} rotation={[0, -Math.PI / 2, 0]}>
      <mesh position={[0, 0.28, 0.04]} castShadow receiveShadow>
        <boxGeometry args={[0.19, 0.56, 0.54]} />
        <meshPhysicalMaterial color="#bab5ad" roughness={0.32} clearcoat={0.28} metalness={0.18} />
      </mesh>
      <mesh position={[0, 0.575, 0.08]} castShadow>
        <boxGeometry args={[0.21, 0.032, 0.44]} />
        <meshStandardMaterial color="#d29a7d" roughness={0.18} metalness={0.92} />
      </mesh>
      <mesh position={[0, 0.594, 0.08]}>
        <boxGeometry args={[0.165, 0.008, 0.36]} />
        <meshPhysicalMaterial color="#2a2d33" roughness={0.26} clearcoat={0.6} metalness={0.32} />
      </mesh>
      <mesh position={[0, 0.42, 0.312]}>
        <planeGeometry args={[0.14, 0.075]} />
        <meshStandardMaterial
          map={tex.powerPanel}
          emissiveMap={tex.powerPanel}
          emissive="#ffffff"
          emissiveIntensity={0.6}
          roughness={0.28}
        />
      </mesh>
    </group>
  );
}

/**
 * FLAGSHIP ECONOMY SEAT (3-3-3) — Singapore Airlines / Emirates dove-slate blue-grey (NO green overload!)
 * Smooth pillowed leather headrest, integrated rounded rear shell, full PBR normal/roughness/AO!
 */
function FlagshipEconomySeat({
  seatCode,
  position,
  geos,
  tex,
  adTexture,
}: {
  seatCode: string;
  position: [number, number, number];
  geos: SharedCabinGeometries;
  tex: StaticCabinTextures;
  adTexture: THREE.CanvasTexture;
}) {
  return (
    <group position={position} rotation={[0, -Math.PI / 2, 0]}>
      {[-0.17, 0.17].map((lx) => (
        <mesh key={lx} position={[lx, 0.21, -0.02]} rotation={[0.08, 0, 0]} castShadow>
          <boxGeometry args={[0.036, 0.43, 0.09]} />
          <meshStandardMaterial color="#757e8a" roughness={0.32} metalness={0.82} />
        </mesh>
      ))}
      <mesh position={[0, 0.34, -0.02]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.022, 0.022, 0.38, 12]} />
        <meshStandardMaterial color="#5d6673" roughness={0.34} metalness={0.8} />
      </mesh>

      <mesh geometry={geos.ecoCushion} position={[0, 0.42, 0.02]} castShadow receiveShadow>
        <meshStandardMaterial
          map={tex.ecoFabric.map}
          normalMap={tex.ecoFabric.normalMap}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughnessMap={tex.ecoFabric.roughnessMap}
          aoMap={tex.ecoFabric.aoMap}
          aoMapIntensity={0.48}
        />
      </mesh>

      <group position={[0, 0.47, -0.17]} rotation={[-0.16, 0, 0]}>
        <mesh geometry={geos.ecoBack} position={[0, 0.33, 0]} castShadow receiveShadow>
          <meshStandardMaterial
            map={tex.ecoFabric.map}
            normalMap={tex.ecoFabric.normalMap}
            normalScale={new THREE.Vector2(0.85, 0.85)}
            roughnessMap={tex.ecoFabric.roughnessMap}
            aoMap={tex.ecoFabric.aoMap}
            aoMapIntensity={0.48}
          />
        </mesh>
        <mesh geometry={geos.ecoRearShell} position={[0, 0.32, -0.04]} castShadow receiveShadow>
          <meshPhysicalMaterial color="#efeae1" roughness={0.32} clearcoat={0.36} metalness={0.06} />
        </mesh>
        <mesh position={[0, 0.32, -0.064]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.37, 0.56]} />
          <meshStandardMaterial map={tex.ecoRearDetail} roughness={0.42} />
        </mesh>
        <mesh position={[0, 0.44, -0.068]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.31, 0.178]} />
          <meshPhysicalMaterial
            map={adTexture}
            emissiveMap={adTexture}
            emissive="#ffffff"
            emissiveIntensity={0.9}
            clearcoat={0.85}
            clearcoatRoughness={0.08}
          />
        </mesh>
        <SeatPlaque label={seatCode} position={[-0.12, 0.565, -0.069]} rotation={[0, Math.PI, 0]} scale={[0.085, 0.04]} />
        {/* Smooth pillowed cognac-espresso headrest (ZERO boxy brick corners!) */}
        <mesh geometry={geos.peHeadrest} position={[0, 0.55, 0.056]} scale={[0.84, 0.72, 0.78]} castShadow>
          <meshStandardMaterial
            map={tex.headrestLeather.map}
            normalMap={tex.headrestLeather.normalMap}
            roughnessMap={tex.headrestLeather.roughnessMap}
            aoMap={tex.headrestLeather.aoMap}
          />
        </mesh>
        <mesh position={[0, 0.55, 0.088]}>
          <planeGeometry args={[0.17, 0.105]} />
          <meshStandardMaterial map={tex.antimacassar} roughness={0.86} />
        </mesh>
      </group>

      <mesh geometry={geos.pePillow} position={[0, 0.56, -0.08]} scale={[0.78, 0.72, 0.7]} rotation={[-0.18, 0, 0]} castShadow>
        <meshStandardMaterial map={tex.pillowFabric} roughness={0.88} />
      </mesh>

      {[-0.225, 0.225].map((ax) => (
        <mesh key={ax} position={[ax, 0.59, 0.01]} castShadow>
          <boxGeometry args={[0.044, 0.032, 0.36]} />
          <meshStandardMaterial color="#3c434a" roughness={0.42} metalness={0.42} />
        </mesh>
      ))}
    </group>
  );
}

export function DreamlinerCabinScene({ mood, isMobile = false }: { mood: MoodKey; isMobile?: boolean }) {
  const moodPreset = MOOD_PRESETS[mood];
  const tex = useMemo(() => createStaticCabinTextures(), []);
  const geos = useMemo(() => createSharedCabinGeometries(), []);
  const ad = useMemo(() => createAnimatedAdTexture(), []);
  const windowSky = useMemo(() => createWindowSkyTexture(mood), [mood]);

  const groupRef = useRef<THREE.Group>(null);
  const lastDrawRef = useRef(-1);

  useEffect(() => () => {
    tex.dispose();
    geos.dispose();
    ad.dispose();
  }, [tex, geos, ad]);

  useEffect(() => () => windowSky.dispose(), [windowSky]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    // Smooth 10fps animated IFE texture refresh (huge mobile GPU bandwidth savings!)
    if (t - lastDrawRef.current >= (isMobile ? 0.14 : 0.09)) {
      lastDrawRef.current = t;
      ad.drawFrame(t);
    }
    if (groupRef.current) {
      groupRef.current.position.y = Math.sin(t * 0.45) * 0.002;
    }
  });

  const bizRows = [2.0, 4.05, 6.1, 8.15];
  const peRows = [11.4, 12.48, 13.56, 14.64, 15.72];
  const ecoRows = [18.25, 19.11, 19.97, 20.83, 21.69, 22.55, 23.41, 24.27];

  return (
    <group ref={groupRef}>
      <color attach="background" args={[moodPreset.fogColor]} />
      <fog attach="fog" args={[moodPreset.fogColor, 18, 44]} />

      {/* Ultra-fast high-FPS lighting rig: 1 hemi + 1 key sun + baked ContactShadows (zero dynamic pointLights!) */}
      <hemisphereLight args={[moodPreset.hemiTop, moodPreset.hemiBottom, moodPreset.hemiIntensity * 1.12]} />
      <ambientLight color={moodPreset.ambient} intensity={moodPreset.ambientIntensity * 1.25} />
      <directionalLight
        position={[11, 7, 10]}
        intensity={moodPreset.sunIntensity * 1.05}
        color={moodPreset.sunColor}
        castShadow={!isMobile}
        shadow-mapSize={isMobile ? [512, 512] : [1024, 1024]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.03}
      />

      {/* Baked 1-frame Ambient Occlusion contact shadows (0 ongoing GPU cost per frame!) */}
      <ContactShadows
        position={[CABIN_LENGTH / 2, 0.006, 0]}
        scale={[CABIN_LENGTH, HALF_WIDTH * 2]}
        blur={2.0}
        opacity={0.36}
        far={1.5}
        resolution={isMobile ? 256 : 512}
        color="#142220"
        frames={1}
      />

      <FuselageArchitecture tex={tex} windowSky={windowSky} geos={geos} moodPreset={moodPreset} mood={mood} />

      {/* ZONE 1 — ROYAL BUSINESS CLASS (1-2-1, Rows 1–4, Facing NOSE -X) */}
      {bizRows.map((x, rIdx) => {
        const row = rIdx + 1;
        return (
          <group key={`biz-${x}`}>
            <RoyalBusinessSuite seatCode={`${row}A`} position={[x, 0, -2.02]} geos={geos} tex={tex} adTexture={ad.texture} sideSign={1} />
            <RoyalBusinessSuite seatCode={`${row}E`} position={[x, 0, -0.45]} geos={geos} tex={tex} adTexture={ad.texture} sideSign={-1} />
            <RoyalBusinessSuite seatCode={`${row}F`} position={[x, 0, 0.45]} geos={geos} tex={tex} adTexture={ad.texture} sideSign={1} />
            <RoyalBusinessSuite seatCode={`${row}K`} position={[x, 0, 2.02]} geos={geos} tex={tex} adTexture={ad.texture} sideSign={-1} />
          </group>
        );
      })}

      <CurtainedClassDivider x={9.95} tex={tex} geos={geos} />

      {/* ZONE 2 — SIGNATURE PREMIUM ECONOMY (2-2-2, Rows 10–14, Facing NOSE -X) */}
      {peRows.map((x, rIdx) => {
        const row = 10 + rIdx;
        return (
          <group key={`pe-${x}`}>
            <PremiumEconomySeat seatCode={`${row}A`} position={[x, 0, -2.28]} geos={geos} tex={tex} adTexture={ad.texture} lampSide={-1} withProps={rIdx % 2 === 0} wingSides={[-0.29]} />
            <PremiumEconomyConsole position={[x, 0, -1.92]} tex={tex} />
            <PremiumEconomySeat seatCode={`${row}C`} position={[x, 0, -1.56]} geos={geos} tex={tex} adTexture={ad.texture} lampSide={1} withProps wingSides={[0.29]} />

            <PremiumEconomySeat seatCode={`${row}D`} position={[x, 0, -0.36]} geos={geos} tex={tex} adTexture={ad.texture} lampSide={-1} withProps wingSides={[-0.29]} />
            <PremiumEconomyConsole position={[x, 0, 0.0]} tex={tex} />
            <PremiumEconomySeat seatCode={`${row}G`} position={[x, 0, 0.36]} geos={geos} tex={tex} adTexture={ad.texture} lampSide={1} withProps wingSides={[0.29]} />

            <PremiumEconomySeat seatCode={`${row}H`} position={[x, 0, 1.56]} geos={geos} tex={tex} adTexture={ad.texture} lampSide={-1} withProps wingSides={[-0.29]} />
            <PremiumEconomyConsole position={[x, 0, 1.92]} tex={tex} />
            <PremiumEconomySeat seatCode={`${row}K`} position={[x, 0, 2.28]} geos={geos} tex={tex} adTexture={ad.texture} lampSide={1} withProps wingSides={[0.29]} />
          </group>
        );
      })}

      <CurtainedClassDivider x={17.05} tex={tex} geos={geos} />

      {/* ZONE 3 — FLAGSHIP ECONOMY (3-3-3, Rows 20–27, Facing NOSE -X) */}
      {ecoRows.map((x, rIdx) => {
        const row = 20 + rIdx;
        const letters = ['A', 'B', 'C', 'D', 'E', 'G', 'H', 'J', 'K'];
        const zs = [-2.34, -1.87, -1.40, -0.47, 0.0, 0.47, 1.40, 1.87, 2.34];
        return (
          <group key={`eco-${x}`}>
            {zs.map((z, idx) => (
              <FlagshipEconomySeat
                key={z}
                seatCode={`${row}${letters[idx]}`}
                position={[x, 0, z]}
                geos={geos}
                tex={tex}
                adTexture={ad.texture}
              />
            ))}
          </group>
        );
      })}
    </group>
  );
}
