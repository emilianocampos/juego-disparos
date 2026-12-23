'use client';

interface EnvironmentSkyProps {
  isMobile?: boolean;
  quality?: 'low' | 'medium' | 'high';
}

export function EnvironmentSky({
  isMobile = false,
  quality = 'high',
}: EnvironmentSkyProps) {
  const shadowSize = isMobile || quality !== 'high' ? 512 : 1024;
  const showPerimeterPointLights = !isMobile && quality === 'high';

  return (
    <>
      {/* Brighter stadium arena twilight backdrop */}
      <color attach="background" args={['#142038']} />
      <fog attach="fog" args={['#142038', 75, 195]} />

      {/* Strong even stadium fill lighting */}
      <ambientLight intensity={isMobile ? 1.45 : 1.18} color="#f1f5f9" />
      <hemisphereLight args={['#e0f2fe', '#334155', isMobile ? 1.55 : 1.3]} />

      {/* Main overhead arena spotlight */}
      <directionalLight
        position={[18, 42, 22]}
        intensity={2.6}
        color="#ffffff"
        castShadow={quality !== 'low'}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-near={2}
        shadow-camera-far={125}
        shadow-camera-left={-32}
        shadow-camera-right={32}
        shadow-camera-top={32}
        shadow-camera-bottom={-32}
        shadow-bias={-0.0005}
      />

      {/* Secondary stadium fill light from opposite angle */}
      <directionalLight
        position={[-22, 28, -20]}
        intensity={1.35}
        color="#dbeafe"
      />

      {/* Arena perimeter stadium lights (desktop high quality only to save mobile fragment shader cost) */}
      {showPerimeterPointLights && (
        <>
          <pointLight position={[-26, 16, -20]} intensity={95} distance={90} color="#60a5fa" />
          <pointLight position={[26, 16, -20]} intensity={95} distance={90} color="#38bdf8" />
          <pointLight position={[0, 22, 25]} intensity={85} distance={85} color="#f8fafc" />
        </>
      )}
    </>
  );
}
