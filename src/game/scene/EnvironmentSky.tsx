'use client';

export function EnvironmentSky() {
  return (
    <>
      {/* Brighter stadium arena twilight backdrop */}
      <color attach="background" args={['#142038']} />
      <fog attach="fog" args={['#142038', 42, 105]} />

      {/* Strong even stadium fill lighting */}
      <ambientLight intensity={1.15} color="#f1f5f9" />
      <hemisphereLight args={['#e0f2fe', '#334155', 1.25]} />

      {/* Main overhead arena spotlight */}
      <directionalLight
        position={[12, 26, 14]}
        intensity={2.6}
        color="#ffffff"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={2}
        shadow-camera-far={60}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-bias={-0.0005}
      />

      {/* Secondary stadium fill light from opposite angle */}
      <directionalLight
        position={[-14, 18, -12]}
        intensity={1.35}
        color="#dbeafe"
      />

      {/* Arena perimeter stadium lights */}
      <pointLight position={[-15, 11, -11]} intensity={55} distance={48} color="#60a5fa" />
      <pointLight position={[15, 11, -11]} intensity={55} distance={48} color="#38bdf8" />
      <pointLight position={[0, 14, 14]} intensity={45} distance={45} color="#f8fafc" />
    </>
  );
}
