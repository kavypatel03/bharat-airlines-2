import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

interface RouteNode {
  iata: string;
  city: string;
  lat: number;
  lon: number;
  isHub?: boolean;
}

const NODES: RouteNode[] = [
  { iata: 'DEL', city: 'New Delhi', lat: 28.56, lon: 77.1, isHub: true },
  { iata: 'BOM', city: 'Mumbai', lat: 19.09, lon: 72.87, isHub: true },
  { iata: 'BLR', city: 'Bengaluru', lat: 13.2, lon: 77.71, isHub: true },
  { iata: 'DXB', city: 'Dubai', lat: 25.25, lon: 55.36 },
  { iata: 'SIN', city: 'Singapore', lat: 1.36, lon: 103.99 },
  { iata: 'LHR', city: 'London', lat: 51.47, lon: -0.45 },
  { iata: 'FRA', city: 'Frankfurt', lat: 50.04, lon: 8.56 },
  { iata: 'SYD', city: 'Sydney', lat: -33.94, lon: 151.18 },
];

const ARCS: Array<[string, string]> = [
  ['DEL', 'DXB'],
  ['DEL', 'LHR'],
  ['DEL', 'FRA'],
  ['BOM', 'DXB'],
  ['BOM', 'SIN'],
  ['BLR', 'SIN'],
  ['DEL', 'SIN'],
  ['SIN', 'SYD'],
];

function latLonToVec3(lat: number, lon: number, radius = 2.02): THREE.Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

function GlobeMesh({ onSelectRoute }: { onSelectRoute: (origin: string, dest: string) => void }) {
  const groupRef = useRef<THREE.Group>(null);
  const nodeMap = useMemo(() => new Map(NODES.map((n) => [n.iata, n])), []);

  const curves = useMemo(() => {
    return ARCS.map(([from, to]) => {
      const a = latLonToVec3(nodeMap.get(from)!.lat, nodeMap.get(from)!.lon, 2.02);
      const b = latLonToVec3(nodeMap.get(to)!.lat, nodeMap.get(to)!.lon, 2.02);
      const mid = a.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(2.45 + a.distanceTo(b) * 0.14);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      return { from, to, points: curve.getPoints(32) };
    });
  }, [nodeMap]);

  useFrame((_state, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.08;
    }
  });

  return (
    <group ref={groupRef} rotation={[0.28, -2.55, 0]}>
      <mesh>
        <sphereGeometry args={[2, 48, 48]} />
        <meshStandardMaterial color="#36102E" roughness={0.65} metalness={0.2} />
      </mesh>
      <mesh>
        <sphereGeometry args={[2.005, 24, 24]} />
        <meshBasicMaterial color="#C9A24B" wireframe transparent opacity={0.14} />
      </mesh>

      {curves.map((c) => (
        <Line key={`${c.from}-${c.to}`} points={c.points} color="#E6CE8D" lineWidth={1.6} transparent opacity={0.85} />
      ))}

      {NODES.map((n) => {
        const pos = latLonToVec3(n.lat, n.lon, 2.05);
        return (
          <group key={n.iata} position={pos}>
            <mesh onClick={() => onSelectRoute(n.isHub ? n.iata : 'DEL', n.isHub ? 'DXB' : n.iata)}>
              <sphereGeometry args={[n.isHub ? 0.065 : 0.045, 16, 16]} />
              <meshStandardMaterial color={n.isHub ? '#C9A24B' : '#F8F3E8'} emissive={n.isHub ? '#C9A24B' : '#47143D'} emissiveIntensity={0.6} />
            </mesh>
            <Html distanceFactor={8} style={{ pointerEvents: 'auto' }}>
              <button
                type="button"
                onClick={() => onSelectRoute(n.isHub ? n.iata : 'DEL', n.isHub ? 'DXB' : n.iata)}
                style={{
                  background: n.isHub ? '#C9A24B' : 'rgba(71,20,61,0.9)',
                  color: n.isHub ? '#2B0B24' : '#F8F3E8',
                  border: '1px solid #C9A24B',
                  borderRadius: 999,
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '2px 6px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
                aria-label={`Select route involving ${n.city} (${n.iata})`}
              >
                {n.iata}
              </button>
            </Html>
          </group>
        );
      })}
    </group>
  );
}

export default function RouteGlobe3D({ onSelectRoute }: { onSelectRoute: (origin: string, dest: string) => void }) {
  return (
    <div style={{ width: '100%', height: 380, borderRadius: 18, overflow: 'hidden', background: 'radial-gradient(circle, #280B22 0%, #140411 100%)', border: '1px solid rgba(201,162,75,0.45)' }} aria-label="Interactive 3D route network globe">
      <Canvas camera={{ position: [0, 0.8, 5.6], fov: 42 }} dpr={[1, 1.5]}>
        <ambientLight intensity={0.9} />
        <directionalLight position={[5, 5, 5]} intensity={1.4} color="#FFF3D6" />
        <GlobeMesh onSelectRoute={onSelectRoute} />
        <OrbitControls enableZoom={false} enablePan={false} />
      </Canvas>
    </div>
  );
}
