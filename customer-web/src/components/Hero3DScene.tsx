import { Suspense, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls, useGLTF } from '@react-three/drei';
import type * as THREE from 'three';

function AircraftModel() {
  const { scene } = useGLTF('/models/b787_8.glb');
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!groupRef.current) return;
    const t = state.clock.getElapsedTime();
    groupRef.current.position.y = Math.sin(t * 0.8) * 0.14;
    groupRef.current.rotation.z = Math.sin(t * 0.45) * 0.04;
    groupRef.current.rotation.y = Math.sin(t * 0.25) * 0.12 - 0.55;
  });

  return (
    <group ref={groupRef} scale={0.075} position={[0, -0.1, 0]}>
      <primitive object={scene} />
    </group>
  );
}

useGLTF.preload('/models/b787_8.glb');

export default function Hero3DScene() {
  return (
    <div style={{ width: '100%', height: 340, borderRadius: 18, overflow: 'hidden', background: 'radial-gradient(circle at 60% 30%, #68245B 0%, #47143D 52%, #21081C 100%)', border: '1px solid rgba(201,162,75,0.45)' }} aria-label="Interactive 3D view of the Bharat Airlines Dreamliner aircraft">
      <Canvas camera={{ position: [4.2, 1.5, 5.2], fov: 38 }} dpr={[1, 1.5]}>
        <ambientLight intensity={0.75} />
        <directionalLight position={[6, 8, 4]} intensity={1.8} color="#FFF3D6" />
        <directionalLight position={[-5, 2, -4]} intensity={0.8} color="#C9A24B" />
        <Suspense fallback={null}>
          <AircraftModel />
          <Environment preset="city" />
          <ContactShadows position={[0, -1.2, 0]} opacity={0.35} scale={10} blur={2.4} far={4} />
        </Suspense>
        <OrbitControls enableZoom={false} enablePan={false} autoRotate autoRotateSpeed={0.45} maxPolarAngle={Math.PI / 2} minPolarAngle={Math.PI / 4} />
      </Canvas>
    </div>
  );
}
