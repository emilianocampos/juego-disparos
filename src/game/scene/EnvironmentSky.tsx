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
      <fog attach="fog" args={['#142038', 105, 270]} />

      {/* Strong even stadium fill lighting */}
      <ambientLight intensity={isMobile ? 1.45 : 1.18} color="#f1f5f9" />
      <hemisphereLight args={['#e0f2fe', '#334155', isMobile ? 1.55 : 1.3]} />

      {/* Main overhead arena spotlight */}
      <directionalLight
        position={[24, 56, 28]}
        intensity={2.6}
        color="#ffffff"
        castShadow={quality !== 'low'}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-near={2}
        shadow-camera-far={175}
        shadow-camera-left={-46}
        shadow-camera-right={46}
        shadow-camera-top={46}
        shadow-camera-bottom={-46}
        shadow-bias={-0.0005}
      />

      {/* Secondary stadium fill light from opposite angle */}
      <directionalLight
        position={[-28, 36, -26]}
        intensity={1.35}
        color="#dbeafe"
      />

      {/* Arena perimeter stadium lights (desktop high quality only to save mobile fragment shader cost) */}
      {showPerimeterPointLights && (
        <>
          <pointLight position={[-38, 20, -30]} intensity={130} distance={125} color="#60a5fa" />
          <pointLight position={[38, 20, -30]} intensity={130} distance={125} color="#38bdf8" />
          <pointLight position={[0, 26, 36]} intensity={115} distance={120} color="#f8fafc" />
        </>
      )}
    </>
  );
}
