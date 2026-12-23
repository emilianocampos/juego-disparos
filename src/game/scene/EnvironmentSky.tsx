'use client';

export function EnvironmentSky() {
  return (
    <>
      {/* Brighter stadium arena twilight backdrop */}
      <color attach="background" args={['#142038']} />
      <fog attach="fog" args={['#142038', 75, 185]} />

      {/* Strong even stadium fill lighting */}
      <ambientLight intensity={1.15} color="#f1f5f9" />
      <hemisphereLight args={['#e0f2fe', '#334155', 1.25]} />

      {/* Main overhead arena spotlight */}
      <directionalLight
        position={[18, 42, 22]}
        intensity={2.6}
        color="#ffffff"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={2}
        shadow-camera-far={120}
        shadow-camera-left={-34}
        shadow-camera-right={34}
        shadow-camera-top={34}
        shadow-camera-bottom={-34}
        shadow-bias={-0.0005}
      />

      {/* Secondary stadium fill light from opposite angle */}
      <directionalLight
        position={[-22, 28, -20]}
        intensity={1.35}
        color="#dbeafe"
      />

      {/* Arena perimeter stadium lights */}
      <pointLight position={[-28, 16, -22]} intensity={85} distance={85} color="#60a5fa" />
      <pointLight position={[28, 16, -22]} intensity={85} distance={85} color="#38bdf8" />
      <pointLight position={[0, 22, 26]} intensity={70} distance={80} color="#f8fafc" />
    </>
  );
}
