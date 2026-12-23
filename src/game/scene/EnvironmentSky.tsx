'use client';

export function EnvironmentSky() {
  return (
    <>
      {/* Brighter stadium arena twilight backdrop */}
      <color attach="background" args={['#142038']} />
      <fog attach="fog" args={['#142038', 140, 360]} />

      {/* Strong even stadium fill lighting */}
      <ambientLight intensity={1.18} color="#f1f5f9" />
      <hemisphereLight args={['#e0f2fe', '#334155', 1.3]} />

      {/* Main overhead arena spotlight */}
      <directionalLight
        position={[32, 76, 38]}
        intensity={2.6}
        color="#ffffff"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={2}
        shadow-camera-far={230}
        shadow-camera-left={-68}
        shadow-camera-right={68}
        shadow-camera-top={68}
        shadow-camera-bottom={-68}
        shadow-bias={-0.0005}
      />

      {/* Secondary stadium fill light from opposite angle */}
      <directionalLight
        position={[-38, 48, -36]}
        intensity={1.35}
        color="#dbeafe"
      />

      {/* Arena perimeter stadium lights */}
      <pointLight position={[-54, 24, -44]} intensity={175} distance={170} color="#60a5fa" />
      <pointLight position={[54, 24, -44]} intensity={175} distance={170} color="#38bdf8" />
      <pointLight position={[0, 34, 52]} intensity={150} distance={165} color="#f8fafc" />
    </>
  );
}
