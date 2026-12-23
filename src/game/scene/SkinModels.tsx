'use client';

import { useMemo } from 'react';
import * as THREE from 'three';

let cachedMessiTextures: {
  front: THREE.CanvasTexture;
  back: THREE.CanvasTexture;
  side: THREE.CanvasTexture;
  shortLeft: THREE.CanvasTexture;
  shortRight: THREE.CanvasTexture;
} | null = null;

function getMessiTextures() {
  if (typeof document === 'undefined') return null;
  if (cachedMessiTextures) return cachedMessiTextures;

  // Helper to paint vertical Albiceleste stripes
  const paintStripes = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#f4f7fb';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#5eb8ec';
    // 3 vertical sky-blue stripes matching Argentina's classic kit
    const stripeW = Math.round(w / 5);
    ctx.fillRect(0, 0, stripeW, h);
    ctx.fillRect(stripeW * 2, 0, stripeW, h);
    ctx.fillRect(stripeW * 4, 0, w - stripeW * 4, h);

    // Subtle fabric shading on edges
    const shade = ctx.createLinearGradient(0, 0, w, 0);
    shade.addColorStop(0, 'rgba(15, 23, 42, 0.22)');
    shade.addColorStop(0.18, 'rgba(15, 23, 42, 0)');
    shade.addColorStop(0.82, 'rgba(15, 23, 42, 0)');
    shade.addColorStop(1, 'rgba(15, 23, 42, 0.22)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  };

  // 1. FRONT JERSEY TEXTURE (10 + golden world champion badge + black collar)
  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = 256;
  frontCanvas.height = 256;
  const fCtx = frontCanvas.getContext('2d');
  if (fCtx) {
    paintStripes(fCtx, 256, 256);

    // Black V-neck collar trim at top center
    fCtx.fillStyle = '#0f172a';
    fCtx.beginPath();
    fCtx.moveTo(78, 0);
    fCtx.lineTo(178, 0);
    fCtx.lineTo(140, 34);
    fCtx.lineTo(116, 34);
    fCtx.closePath();
    fCtx.fill();

    // Golden World Champions badge in upper center chest
    fCtx.fillStyle = '#facc15';
    fCtx.strokeStyle = '#ffffff';
    fCtx.lineWidth = 3;
    fCtx.beginPath();
    fCtx.roundRect(113, 46, 30, 36, 6);
    fCtx.fill();
    fCtx.stroke();

    // Brand logo (viewer's left) & AFA gold crest (viewer's right)
    fCtx.fillStyle = '#0f172a';
    fCtx.beginPath();
    fCtx.moveTo(68, 70);
    fCtx.lineTo(84, 54);
    fCtx.lineTo(94, 70);
    fCtx.closePath();
    fCtx.fill();

    fCtx.fillStyle = '#eab308';
    fCtx.beginPath();
    fCtx.arc(182, 62, 13, 0, Math.PI * 2);
    fCtx.fill();
    // 3 golden stars above crest
    fCtx.fillStyle = '#facc15';
    fCtx.fillRect(175, 43, 4, 4);
    fCtx.fillRect(180, 40, 4, 4);
    fCtx.fillRect(185, 43, 4, 4);

    // Bold black front "10"
    fCtx.fillStyle = '#0b0f17';
    fCtx.font = '900 104px Arial, sans-serif';
    fCtx.textAlign = 'center';
    fCtx.textBaseline = 'middle';
    fCtx.strokeStyle = 'rgba(255,255,255,0.55)';
    fCtx.lineWidth = 4;
    fCtx.strokeText('10', 128, 152);
    fCtx.fillText('10', 128, 152);
  }

  // 2. BACK JERSEY TEXTURE ("MESSI" + large "10")
  const backCanvas = document.createElement('canvas');
  backCanvas.width = 256;
  backCanvas.height = 256;
  const bCtx = backCanvas.getContext('2d');
  if (bCtx) {
    paintStripes(bCtx, 256, 256);

    // Black back collar trim
    bCtx.fillStyle = '#0f172a';
    bCtx.fillRect(72, 0, 112, 16);

    // Tiny gold sun of May below collar
    bCtx.fillStyle = '#facc15';
    bCtx.beginPath();
    bCtx.arc(128, 26, 5, 0, Math.PI * 2);
    bCtx.fill();

    // "MESSI" across upper back
    bCtx.fillStyle = '#0b0f17';
    bCtx.font = '900 42px Arial, sans-serif';
    bCtx.textAlign = 'center';
    bCtx.textBaseline = 'middle';
    bCtx.strokeStyle = 'rgba(255,255,255,0.65)';
    bCtx.lineWidth = 3;
    bCtx.strokeText('MESSI', 128, 62);
    bCtx.fillText('MESSI', 128, 62);

    // Big bold "10" on back
    bCtx.font = '900 132px Arial, sans-serif';
    bCtx.lineWidth = 5;
    bCtx.strokeText('10', 128, 162);
    bCtx.fillText('10', 128, 162);
  }

  // 3. SIDE / SHOULDER JERSEY TEXTURE
  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = 128;
  sideCanvas.height = 128;
  const sCtx = sideCanvas.getContext('2d');
  if (sCtx) {
    sCtx.fillStyle = '#eef4fa';
    sCtx.fillRect(0, 0, 128, 128);
    sCtx.fillStyle = '#5eb8ec';
    sCtx.fillRect(36, 0, 56, 128);
    // 3 black shoulder stripes near top
    sCtx.fillStyle = '#0f172a';
    sCtx.fillRect(0, 4, 128, 6);
    sCtx.fillRect(0, 14, 128, 6);
    sCtx.fillRect(0, 24, 128, 6);
  }

  // 4. LEFT SHORT THIGH ("10" in white on black shorts)
  const shortLCanvas = document.createElement('canvas');
  shortLCanvas.width = 128;
  shortLCanvas.height = 128;
  const slCtx = shortLCanvas.getContext('2d');
  if (slCtx) {
    slCtx.fillStyle = '#0b0e14';
    slCtx.fillRect(0, 0, 128, 128);
    slCtx.fillStyle = '#ffffff';
    slCtx.font = '900 54px Arial, sans-serif';
    slCtx.textAlign = 'center';
    slCtx.textBaseline = 'middle';
    slCtx.fillText('10', 72, 68);
  }

  // 5. RIGHT SHORT THIGH (gold AFA crest on black shorts)
  const shortRCanvas = document.createElement('canvas');
  shortRCanvas.width = 128;
  shortRCanvas.height = 128;
  const srCtx = shortRCanvas.getContext('2d');
  if (srCtx) {
    srCtx.fillStyle = '#0b0e14';
    srCtx.fillRect(0, 0, 128, 128);
    srCtx.fillStyle = '#eab308';
    srCtx.beginPath();
    srCtx.roundRect(42, 42, 30, 38, 8);
    srCtx.fill();
  }

  const front = new THREE.CanvasTexture(frontCanvas);
  const back = new THREE.CanvasTexture(backCanvas);
  const side = new THREE.CanvasTexture(sideCanvas);
  const shortLeft = new THREE.CanvasTexture(shortLCanvas);
  const shortRight = new THREE.CanvasTexture(shortRCanvas);
  front.colorSpace = THREE.SRGBColorSpace;
  back.colorSpace = THREE.SRGBColorSpace;
  side.colorSpace = THREE.SRGBColorSpace;
  shortLeft.colorSpace = THREE.SRGBColorSpace;
  shortRight.colorSpace = THREE.SRGBColorSpace;

  cachedMessiTextures = { front, back, side, shortLeft, shortRight };
  return cachedMessiTextures;
}

let cachedPedimeYaTextures: {
  bagLogo: THREE.CanvasTexture;
  jacketFront: THREE.CanvasTexture;
} | null = null;

function getPedimeYaTextures() {
  if (typeof document === 'undefined') return null;
  if (cachedPedimeYaTextures) return cachedPedimeYaTextures;

  // 1. Thermal Delivery Backpack Texture ("PEDIME YA")
  const bagCanvas = document.createElement('canvas');
  bagCanvas.width = 256;
  bagCanvas.height = 256;
  const bCtx = bagCanvas.getContext('2d');
  if (bCtx) {
    // Signature vibrant crimson-magenta thermal bag base
    const grad = bCtx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#ff1f57');
    grad.addColorStop(1, '#d80b3c');
    bCtx.fillStyle = grad;
    bCtx.fillRect(0, 0, 256, 256);

    // Dark reinforced nylon zipper seam border
    bCtx.strokeStyle = '#0f172a';
    bCtx.lineWidth = 14;
    bCtx.strokeRect(7, 7, 242, 242);

    // Silver-white 3M reflective safety strip near bottom
    bCtx.fillStyle = '#e2e8f0';
    bCtx.fillRect(16, 212, 224, 18);
    bCtx.fillStyle = '#94a3b8';
    bCtx.fillRect(16, 225, 224, 5);

    // White speed/scooter Pin badge above text
    bCtx.fillStyle = '#ffffff';
    bCtx.beginPath();
    bCtx.arc(128, 56, 22, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.fillStyle = '#fa164b';
    bCtx.font = '900 24px Arial, sans-serif';
    bCtx.textAlign = 'center';
    bCtx.textBaseline = 'middle';
    bCtx.fillText('⚡', 128, 57);

    // Bold high-contrast white "PEDIME" + "YA" logo
    bCtx.fillStyle = '#ffffff';
    bCtx.shadowColor = 'rgba(15, 23, 42, 0.45)';
    bCtx.shadowBlur = 6;
    bCtx.shadowOffsetY = 3;
    bCtx.font = 'italic 900 44px Arial, sans-serif';
    bCtx.fillText('PEDIME', 128, 118);

    bCtx.font = 'italic 900 64px Arial, sans-serif';
    bCtx.fillText('YA!', 128, 174);
  }

  // 2. Rider Windbreaker Front Jacket Texture (zipper + backpack straps + chest badge)
  const jCanvas = document.createElement('canvas');
  jCanvas.width = 256;
  jCanvas.height = 256;
  const jCtx = jCanvas.getContext('2d');
  if (jCtx) {
    jCtx.fillStyle = '#f21549';
    jCtx.fillRect(0, 0, 256, 256);

    // Dark charcoal upper chest yoke & center zipper
    jCtx.fillStyle = '#111827';
    jCtx.fillRect(0, 0, 256, 46);
    jCtx.fillRect(123, 0, 10, 256);

    // Black padded backpack shoulder straps coming down front chest + chest buckle
    jCtx.fillStyle = '#090d16';
    jCtx.fillRect(38, 0, 26, 256);
    jCtx.fillRect(192, 0, 26, 256);
    jCtx.fillRect(56, 126, 144, 14);
    jCtx.fillStyle = '#38bdf8';
    jCtx.fillRect(118, 124, 20, 18);

    // Reflective silver chest stripe
    jCtx.fillStyle = '#f1f5f9';
    jCtx.fillRect(0, 198, 256, 12);

    // Small white "PEDIME YA" chest print
    jCtx.fillStyle = '#ffffff';
    jCtx.font = '900 18px Arial, sans-serif';
    jCtx.textAlign = 'center';
    jCtx.fillText('PEDIME YA', 150, 86);
  }

  const bagLogo = new THREE.CanvasTexture(bagCanvas);
  const jacketFront = new THREE.CanvasTexture(jCanvas);
  bagLogo.colorSpace = THREE.SRGBColorSpace;
  jacketFront.colorSpace = THREE.SRGBColorSpace;

  cachedPedimeYaTextures = { bagLogo, jacketFront };
  return cachedPedimeYaTextures;
}

export interface RobotPalette {
  armor: string;
  secondary: string;
  metalness: number;
  roughness: number;
  trimOverride?: string;
}

export function getRobotPalette(skinId: string): RobotPalette {
  switch (skinId) {
    case 'robot_chrome':
      return {
        armor: '#cbd5e1',
        secondary: '#64748b',
        metalness: 0.88,
        roughness: 0.16,
        trimOverride: '#00e5ff',
      };
    case 'robot_crimson':
      return {
        armor: '#450a0a',
        secondary: '#1c1917',
        metalness: 0.55,
        roughness: 0.3,
        trimOverride: '#ff4500',
      };
    case 'robot_emerald':
      return {
        armor: '#062c22',
        secondary: '#0f172a',
        metalness: 0.5,
        roughness: 0.32,
        trimOverride: '#10b981',
      };
    case 'robot_gold':
      return {
        armor: '#eab308',
        secondary: '#78350f',
        metalness: 0.92,
        roughness: 0.18,
        trimOverride: '#fef08a',
      };
    default:
      return {
        armor: '#0f172a',
        secondary: '#111827',
        metalness: 0.45,
        roughness: 0.36,
      };
  }
}

/**
 * 3D Hat Attachment mounted on `[0, headTopY, 0]` inside the head group (local +X is forward).
 */
export function HatAttachment({
  hatId,
  accentColor,
  yOffset = 0,
}: {
  hatId?: string | null;
  accentColor: string;
  yOffset?: number;
}) {
  if (!hatId || hatId === 'hat_none') return null;

  return (
    <group position={[0, 0.16 + yOffset, 0]}>
      {hatId === 'hat_cap' && (
        <group>
          {/* Cap dome */}
          <mesh position={[0, 0.04, 0]} castShadow>
            <boxGeometry args={[0.32, 0.11, 0.31]} />
            <meshStandardMaterial color="#0284c7" roughness={0.5} />
          </mesh>
          {/* Forward visor bill (+X) */}
          <mesh position={[0.21, 0.0, 0]} castShadow>
            <boxGeometry args={[0.18, 0.03, 0.27]} />
            <meshStandardMaterial color="#0369a1" roughness={0.45} />
          </mesh>
          {/* Top button */}
          <mesh position={[0, 0.1, 0]}>
            <sphereGeometry args={[0.025, 8, 8]} />
            <meshStandardMaterial color="#38bdf8" />
          </mesh>
        </group>
      )}

      {hatId === 'hat_cowboy' && (
        <group>
          {/* Wide curved cowboy brim */}
          <mesh position={[0, 0.01, 0]} scale={[1.1, 1, 1.25]} castShadow>
            <cylinderGeometry args={[0.31, 0.33, 0.035, 16]} />
            <meshStandardMaterial color="#92400e" roughness={0.65} />
          </mesh>
          {/* Crown */}
          <mesh position={[0, 0.1, 0]} castShadow>
            <cylinderGeometry args={[0.15, 0.19, 0.17, 12]} />
            <meshStandardMaterial color="#78350f" roughness={0.6} />
          </mesh>
          {/* Leather band + gold buckle */}
          <mesh position={[0, 0.04, 0]}>
            <cylinderGeometry args={[0.188, 0.195, 0.035, 12]} />
            <meshStandardMaterial color="#1c1917" roughness={0.4} />
          </mesh>
          <mesh position={[0.19, 0.04, 0]}>
            <boxGeometry args={[0.02, 0.04, 0.05]} />
            <meshStandardMaterial color="#facc15" metalness={0.85} roughness={0.2} />
          </mesh>
        </group>
      )}

      {hatId === 'hat_tophat' && (
        <group>
          <mesh position={[0, 0.01, 0]} castShadow>
            <cylinderGeometry args={[0.27, 0.27, 0.03, 18]} />
            <meshStandardMaterial color="#090d16" roughness={0.3} metalness={0.3} />
          </mesh>
          <mesh position={[0, 0.16, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.17, 0.28, 16]} />
            <meshStandardMaterial color="#0f172a" roughness={0.28} metalness={0.35} />
          </mesh>
          {/* Golden satin ribbon */}
          <mesh position={[0, 0.05, 0]}>
            <cylinderGeometry args={[0.176, 0.176, 0.045, 16]} />
            <meshStandardMaterial color="#eab308" metalness={0.8} roughness={0.2} />
          </mesh>
        </group>
      )}

      {hatId === 'hat_headphones' && (
        <group position={[0, -0.14, 0]}>
          {/* Headband arch over head */}
          <mesh position={[0, 0.18, 0]}>
            <boxGeometry args={[0.08, 0.04, 0.38]} />
            <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.3} />
          </mesh>
          {/* Left & Right glowing RGB earcups */}
          {[-0.19, 0.19].map((zSide, idx) => (
            <group key={idx} position={[0, 0.02, zSide]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.09, 0.09, 0.06, 14]} />
                <meshStandardMaterial color="#0f172a" metalness={0.5} roughness={0.3} />
              </mesh>
              <mesh position={[0, 0, zSide > 0 ? 0.032 : -0.032]} rotation={[Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.05, 0.078, 16]} />
                <meshBasicMaterial color={accentColor} toneMapped={false} side={THREE.DoubleSide} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {hatId === 'hat_viking' && (
        <group>
          {/* Iron dome */}
          <mesh position={[0, 0.04, 0]} castShadow>
            <sphereGeometry args={[0.19, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
            <meshStandardMaterial color="#64748b" metalness={0.78} roughness={0.28} />
          </mesh>
          {/* Rim */}
          <mesh position={[0, 0.01, 0]}>
            <cylinderGeometry args={[0.195, 0.195, 0.04, 14]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
          </mesh>
          {/* Left & Right curved ivory horns */}
          {[-1, 1].map((dir) => (
            <group key={dir} position={[0, 0.05, dir * 0.18]} rotation={[dir * -0.55, 0, 0]}>
              <mesh position={[0, 0.09, dir * 0.06]}>
                <coneGeometry args={[0.05, 0.24, 10]} />
                <meshStandardMaterial color="#fef3c7" roughness={0.35} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {hatId === 'hat_halo' && (
        <mesh position={[0, 0.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.21, 0.028, 10, 24]} />
          <meshBasicMaterial color="#38bdf8" toneMapped={false} />
        </mesh>
      )}

      {hatId === 'hat_crown' && (
        <group position={[0, 0.05, 0]}>
          {/* Golden crown band */}
          <mesh castShadow>
            <cylinderGeometry args={[0.18, 0.165, 0.11, 8]} />
            <meshStandardMaterial
              color="#facc15"
              emissive="#ca8a04"
              emissiveIntensity={0.25}
              metalness={0.92}
              roughness={0.16}
            />
          </mesh>
          {/* Crown spikes + ruby/cyan gems */}
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (i / 6) * Math.PI * 2;
            return (
              <group key={i} position={[Math.cos(a) * 0.16, 0.09, Math.sin(a) * 0.16]}>
                <mesh>
                  <coneGeometry args={[0.04, 0.1, 6]} />
                  <meshStandardMaterial color="#fde047" metalness={0.92} roughness={0.15} />
                </mesh>
                <mesh position={[0, -0.06, 0]}>
                  <sphereGeometry args={[0.022, 6, 6]} />
                  <meshBasicMaterial
                    color={i % 2 === 0 ? '#ff2a6d' : '#00e5ff'}
                    toneMapped={false}
                  />
                </mesh>
              </group>
            );
          })}
        </group>
      )}
    </group>
  );
}

/**
 * Renders a single articulated leg (hip pivot at `[0, 0.58, +-0.14]`) for Robot or Real skins.
 */
export function CharacterLegMesh({
  skinId,
  side,
}: {
  skinId: string;
  side: 'left' | 'right';
}) {
  const messiTex = useMemo(
    () => (skinId === 'real_messi_10' ? getMessiTextures() : null),
    [skinId]
  );

  if (skinId === 'real_messi_10') {
    const thighTex = side === 'left' ? messiTex?.shortLeft : messiTex?.shortRight;
    const blackMat = <meshStandardMaterial color="#0b0e14" roughness={0.62} />;

    return (
      <>
        {/* Black football short leg with "10" on left thigh / gold crest on right + white 3-stripes */}
        <mesh position={[0, -0.1, 0]} castShadow>
          <boxGeometry args={[0.2, 0.23, 0.185]} />
          {thighTex ? (
            <>
              <meshStandardMaterial attach="material-0" map={thighTex} roughness={0.58} />
              <meshStandardMaterial attach="material-1" color="#0b0e14" roughness={0.62} />
              <meshStandardMaterial attach="material-2" color="#0b0e14" roughness={0.62} />
              <meshStandardMaterial attach="material-3" color="#0b0e14" roughness={0.62} />
              <meshStandardMaterial attach="material-4" color="#0b0e14" roughness={0.62} />
              <meshStandardMaterial attach="material-5" color="#0b0e14" roughness={0.62} />
            </>
          ) : (
            blackMat
          )}
        </mesh>
        {/* White lateral stripe on outer side of short */}
        <mesh position={[0, -0.1, side === 'right' ? 0.095 : -0.095]}>
          <boxGeometry args={[0.045, 0.22, 0.008]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.5} />
        </mesh>

        {/* Exposed warm skin knee / upper calf */}
        <mesh position={[0, -0.255, 0]} castShadow>
          <boxGeometry args={[0.15, 0.09, 0.145]} />
          <meshStandardMaterial color="#d9a382" roughness={0.55} />
        </mesh>

        {/* Top Albiceleste sock bands (celeste - white - celeste) */}
        <mesh position={[0, -0.315, 0]}>
          <boxGeometry args={[0.156, 0.045, 0.15]} />
          <meshStandardMaterial color="#5eb8ec" roughness={0.5} />
        </mesh>
        <mesh position={[0, -0.335, 0]}>
          <boxGeometry args={[0.158, 0.018, 0.152]} />
          <meshStandardMaterial color="#ffffff" roughness={0.5} />
        </mesh>

        {/* Lower black football sock */}
        <mesh position={[0, -0.4, 0]} castShadow>
          <boxGeometry args={[0.15, 0.13, 0.145]} />
          <meshStandardMaterial color="#090c12" roughness={0.6} />
        </mesh>

        {/* Metallic Golden Football Boot (Botín Dorado) */}
        <mesh position={[0.045, -0.49, 0]} castShadow>
          <boxGeometry args={[0.24, 0.12, 0.155]} />
          <meshStandardMaterial
            color="#eab308"
            emissive="#a16207"
            emissiveIntensity={0.18}
            metalness={0.82}
            roughness={0.24}
          />
        </mesh>
      </>
    );
  }

  if (skinId === 'real_santa') {
    return (
      <>
        {/* Festive red velvet Santa trousers */}
        <mesh position={[0, -0.19, 0]} castShadow>
          <boxGeometry args={[0.195, 0.36, 0.175]} />
          <meshStandardMaterial color="#dc2626" roughness={0.68} />
        </mesh>
        {/* Fluffy snow-white fur ankle cuff */}
        <mesh position={[0, -0.4, 0]} castShadow>
          <boxGeometry args={[0.215, 0.08, 0.195]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.85} />
        </mesh>
        {/* Classic black Santa winter boot */}
        <mesh position={[0.045, -0.49, 0]} castShadow>
          <boxGeometry args={[0.25, 0.13, 0.175]} />
          <meshStandardMaterial color="#090b10" roughness={0.35} metalness={0.25} />
        </mesh>
      </>
    );
  }

  if (skinId === 'real_pedime_ya') {
    return (
      <>
        {/* Dark moto-rider pants */}
        <mesh position={[0, -0.22, 0]} castShadow>
          <boxGeometry args={[0.18, 0.44, 0.16]} />
          <meshStandardMaterial color="#111827" roughness={0.55} />
        </mesh>
        {/* 3M Silver reflective safety leg band */}
        <mesh position={[0, -0.34, 0]}>
          <boxGeometry args={[0.188, 0.04, 0.168]} />
          <meshStandardMaterial
            color="#f1f5f9"
            emissive="#cbd5e1"
            emissiveIntensity={0.35}
            roughness={0.25}
          />
        </mesh>
        {/* Sporty rider sneaker with white sole */}
        <mesh position={[0.04, -0.47, 0]}>
          <boxGeometry args={[0.24, 0.1, 0.165]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} />
        </mesh>
        <mesh position={[0.04, -0.525, 0]}>
          <boxGeometry args={[0.245, 0.03, 0.17]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </mesh>
      </>
    );
  }

  if (skinId === 'real_agent') {
    return (
      <>
        <mesh position={[0, -0.22, 0]} castShadow>
          <boxGeometry args={[0.18, 0.44, 0.16]} />
          <meshStandardMaterial color="#090b10" roughness={0.5} />
        </mesh>
        <mesh position={[0.04, -0.49, 0]}>
          <boxGeometry args={[0.24, 0.13, 0.16]} />
          <meshStandardMaterial color="#030407" roughness={0.22} metalness={0.4} />
        </mesh>
      </>
    );
  }

  if (skinId === 'real_ninja') {
    return (
      <>
        <mesh position={[0, -0.22, 0]} castShadow>
          <boxGeometry args={[0.17, 0.44, 0.155]} />
          <meshStandardMaterial color="#11131c" roughness={0.65} />
        </mesh>
        {/* Red shin wrap */}
        <mesh position={[0, -0.35, 0]}>
          <boxGeometry args={[0.176, 0.05, 0.16]} />
          <meshStandardMaterial color="#dc2626" roughness={0.5} />
        </mesh>
        <mesh position={[0.04, -0.49, 0]}>
          <boxGeometry args={[0.23, 0.13, 0.155]} />
          <meshStandardMaterial color="#090b10" roughness={0.6} />
        </mesh>
      </>
    );
  }

  // Robot Skins
  const pal = getRobotPalette(skinId);
  return (
    <>
      <mesh position={[0, -0.22, 0]} castShadow>
        <boxGeometry args={[0.18, 0.44, 0.16]} />
        <meshStandardMaterial
          color={pal.secondary}
          roughness={pal.roughness}
          metalness={pal.metalness}
        />
      </mesh>
      <mesh position={[0.04, -0.49, 0]}>
        <boxGeometry args={[0.24, 0.14, 0.17]} />
        <meshStandardMaterial
          color={pal.armor}
          roughness={pal.roughness}
          metalness={Math.min(0.95, pal.metalness + 0.1)}
        />
      </mesh>
    </>
  );
}

/**
 * Renders the Upper Body (Torso + Head + Hat) and Arms for Robot or Real skins.
 */
export function CharacterUpperBodyMesh({
  skinId,
  hatId,
  playerColor,
  hideHeadAndTorso = false,
}: {
  skinId: string;
  hatId?: string | null;
  playerColor: string;
  hideHeadAndTorso?: boolean;
}) {
  const messiTex = useMemo(
    () => (skinId === 'real_messi_10' ? getMessiTextures() : null),
    [skinId]
  );
  const pedimeTex = useMemo(
    () => (skinId === 'real_pedime_ya' ? getPedimeYaTextures() : null),
    [skinId]
  );

  const isMessi = skinId === 'real_messi_10';
  const isSanta = skinId === 'real_santa';
  const isPedimeYa = skinId === 'real_pedime_ya';
  const isAgent = skinId === 'real_agent';
  const isNinja = skinId === 'real_ninja';
  const isHuman = isMessi || isSanta || isPedimeYa || isAgent || isNinja;
  const pal = getRobotPalette(skinId);
  const trimColor = pal.trimOverride ?? playerColor;

  return (
    <>
      {!hideHeadAndTorso && (
        <>
          {/* ================= TORSO ================= */}
          {isMessi ? (
            <group>
              {/* Pelvis Waistband of Black Shorts */}
              <mesh position={[0, 0.61, 0]} castShadow>
                <boxGeometry args={[0.33, 0.11, 0.43]} />
                <meshStandardMaterial color="#0b0e14" roughness={0.62} />
              </mesh>

              {/* Argentina Albiceleste #10 Jersey (Front "10" + Back "MESSI 10") */}
              <mesh position={[0, 0.89, 0]} castShadow>
                <boxGeometry args={[0.34, 0.5, 0.45]} />
                {messiTex ? (
                  <>
                    {/* +X Front chest */}
                    <meshStandardMaterial attach="material-0" map={messiTex.front} roughness={0.58} />
                    {/* -X Back ("MESSI 10") */}
                    <meshStandardMaterial attach="material-1" map={messiTex.back} roughness={0.58} />
                    {/* +Y Top shoulders */}
                    <meshStandardMaterial attach="material-2" map={messiTex.side} roughness={0.58} />
                    {/* -Y Bottom */}
                    <meshStandardMaterial attach="material-3" color="#5eb8ec" roughness={0.6} />
                    {/* +Z Right side */}
                    <meshStandardMaterial attach="material-4" map={messiTex.side} roughness={0.58} />
                    {/* -Z Left side */}
                    <meshStandardMaterial attach="material-5" map={messiTex.side} roughness={0.58} />
                  </>
                ) : (
                  <meshStandardMaterial color="#5eb8ec" roughness={0.58} />
                )}
              </mesh>

              {/* White Short Jersey Shoulder Caps with Black Trim */}
              {[-0.255, 0.255].map((zPos, idx) => (
                <group key={idx} position={[0.04, 1.04, zPos]}>
                  <mesh castShadow>
                    <boxGeometry args={[0.19, 0.16, 0.12]} />
                    <meshStandardMaterial color="#f1f5f9" roughness={0.55} />
                  </mesh>
                  <mesh position={[0, 0.082, 0]}>
                    <boxGeometry args={[0.18, 0.015, 0.11]} />
                    <meshStandardMaterial color="#0f172a" roughness={0.5} />
                  </mesh>
                </group>
              ))}
            </group>
          ) : isSanta ? (
            <group>
              {/* Festive Plump Red Velvet Santa Coat */}
              <mesh position={[0, 0.87, 0]} castShadow>
                <boxGeometry args={[0.38, 0.52, 0.47]} />
                <meshStandardMaterial color="#dc2626" roughness={0.68} />
              </mesh>
              {/* Plush Snow-White Fur Bottom Hem */}
              <mesh position={[0, 0.61, 0]} castShadow>
                <boxGeometry args={[0.405, 0.085, 0.495]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.85} />
              </mesh>
              {/* Plush Snow-White Vertical Center Fur Trim on Front (+X) */}
              <mesh position={[0.192, 0.87, 0]}>
                <boxGeometry args={[0.025, 0.52, 0.11]} />
                <meshStandardMaterial color="#ffffff" roughness={0.85} />
              </mesh>
              {/* Plush White Fur Collar */}
              <mesh position={[0, 1.13, 0]}>
                <boxGeometry args={[0.36, 0.06, 0.42]} />
                <meshStandardMaterial color="#ffffff" roughness={0.85} />
              </mesh>
              {/* Black Leather Waist Belt */}
              <mesh position={[0, 0.74, 0]}>
                <boxGeometry args={[0.398, 0.075, 0.488]} />
                <meshStandardMaterial color="#090d16" roughness={0.38} metalness={0.25} />
              </mesh>
              {/* Gleaming Golden Belt Buckle on Front Belly (+X) */}
              <mesh position={[0.205, 0.74, 0]}>
                <boxGeometry args={[0.02, 0.105, 0.125]} />
                <meshStandardMaterial color="#facc15" metalness={0.9} roughness={0.18} />
              </mesh>
              <mesh position={[0.212, 0.74, 0]}>
                <boxGeometry args={[0.015, 0.055, 0.068]} />
                <meshStandardMaterial color="#090d16" roughness={0.4} />
              </mesh>
            </group>
          ) : isPedimeYa ? (
            <group>
              {/* Delivery Rider Magenta-Red Jacket */}
              <mesh position={[0, 0.87, 0]} castShadow>
                <boxGeometry args={[0.34, 0.52, 0.45]} />
                {pedimeTex ? (
                  <>
                    <meshStandardMaterial
                      attach="material-0"
                      map={pedimeTex.jacketFront}
                      roughness={0.48}
                    />
                    <meshStandardMaterial attach="material-1" color="#e11d48" roughness={0.5} />
                    <meshStandardMaterial attach="material-2" color="#111827" roughness={0.5} />
                    <meshStandardMaterial attach="material-3" color="#0f172a" roughness={0.5} />
                    <meshStandardMaterial attach="material-4" color="#f21549" roughness={0.48} />
                    <meshStandardMaterial attach="material-5" color="#f21549" roughness={0.48} />
                  </>
                ) : (
                  <meshStandardMaterial color="#f21549" roughness={0.48} />
                )}
              </mesh>

              {/* Black Padded Shoulder Harness Straps Wrapping to the Backpack */}
              {[-0.14, 0.14].map((zStrap, idx) => (
                <mesh key={idx} position={[-0.04, 1.14, zStrap]}>
                  <boxGeometry args={[0.34, 0.035, 0.065]} />
                  <meshStandardMaterial color="#090d16" roughness={0.55} />
                </mesh>
              ))}

              {/* ICONIC CUBIC INSULATED THERMAL BACKPACK ("PEDIME YA") ON THE BACK (-X) */}
              <group position={[-0.37, 0.95, 0]}>
                <mesh castShadow>
                  <boxGeometry args={[0.36, 0.48, 0.44]} />
                  {pedimeTex ? (
                    <>
                      {/* +X against rider's back */}
                      <meshStandardMaterial attach="material-0" color="#be123c" roughness={0.55} />
                      {/* -X outer back face ("PEDIME YA!") */}
                      <meshStandardMaterial
                        attach="material-1"
                        map={pedimeTex.bagLogo}
                        roughness={0.42}
                      />
                      {/* +Y top lid */}
                      <meshStandardMaterial attach="material-2" color="#fb184e" roughness={0.45} />
                      {/* -Y bottom base */}
                      <meshStandardMaterial attach="material-3" color="#0f172a" roughness={0.7} />
                      {/* +Z right side ("PEDIME YA!") */}
                      <meshStandardMaterial
                        attach="material-4"
                        map={pedimeTex.bagLogo}
                        roughness={0.42}
                      />
                      {/* -Z left side ("PEDIME YA!") */}
                      <meshStandardMaterial
                        attach="material-5"
                        map={pedimeTex.bagLogo}
                        roughness={0.42}
                      />
                    </>
                  ) : (
                    <meshStandardMaterial color="#fa164b" roughness={0.45} />
                  )}
                </mesh>
                {/* Top thermal lid zipper rim & carry handle */}
                <mesh position={[0, 0.245, 0]}>
                  <boxGeometry args={[0.375, 0.035, 0.455]} />
                  <meshStandardMaterial color="#0f172a" roughness={0.55} />
                </mesh>
                <mesh position={[0, 0.275, 0]}>
                  <boxGeometry args={[0.07, 0.03, 0.16]} />
                  <meshStandardMaterial color="#090d16" roughness={0.5} />
                </mesh>
              </group>
            </group>
          ) : isAgent ? (
            <group>
              {/* Black Tuxedo Suit Jacket */}
              <mesh position={[0, 0.86, 0]} castShadow>
                <boxGeometry args={[0.34, 0.52, 0.44]} />
                <meshStandardMaterial color="#090b10" roughness={0.42} />
              </mesh>
              {/* White Dress Shirt V + Crimson Tie on +X front */}
              <mesh position={[0.172, 0.94, 0]}>
                <boxGeometry args={[0.015, 0.32, 0.14]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.4} />
              </mesh>
              <mesh position={[0.18, 0.91, 0]}>
                <boxGeometry args={[0.018, 0.26, 0.045]} />
                <meshStandardMaterial color="#e11d48" roughness={0.35} />
              </mesh>
            </group>
          ) : isNinja ? (
            <group>
              <mesh position={[0, 0.86, 0]} castShadow>
                <boxGeometry args={[0.34, 0.52, 0.44]} />
                <meshStandardMaterial color="#11131c" roughness={0.62} />
              </mesh>
              {/* Diagonal red ninja sash & waist belt */}
              <mesh position={[0, 0.68, 0]}>
                <boxGeometry args={[0.355, 0.07, 0.455]} />
                <meshStandardMaterial color="#dc2626" roughness={0.48} />
              </mesh>
              <mesh position={[0.174, 0.88, 0]} rotation={[0.48, 0, 0]}>
                <boxGeometry args={[0.015, 0.44, 0.055]} />
                <meshStandardMaterial color="#b91c1c" roughness={0.5} />
              </mesh>
            </group>
          ) : (
            <group>
              <mesh position={[0, 0.86, 0]} castShadow>
                <boxGeometry args={[0.35, 0.53, 0.45]} />
                <meshStandardMaterial
                  color={pal.armor}
                  roughness={pal.roughness}
                  metalness={pal.metalness}
                />
              </mesh>
              <mesh position={[0.182, 0.9, 0]}>
                <boxGeometry args={[0.03, 0.19, 0.25]} />
                <meshStandardMaterial
                  color={trimColor}
                  emissive={trimColor}
                  emissiveIntensity={1.4}
                  toneMapped={false}
                />
              </mesh>
            </group>
          )}

          {/* ================= HEAD & FACE ================= */}
          {isMessi ? (
            <group position={[0, 1.33, 0]}>
              {/* Muscular Neck */}
              <mesh position={[-0.01, -0.16, 0]} castShadow>
                <cylinderGeometry args={[0.095, 0.115, 0.14, 12]} />
                <meshStandardMaterial color="#d49e7d" roughness={0.55} />
              </mesh>

              {/* Sculpted Human Head */}
              <mesh castShadow>
                <boxGeometry args={[0.27, 0.31, 0.26]} />
                <meshStandardMaterial color="#dba685" roughness={0.52} />
              </mesh>

              {/* Ears */}
              {[-0.138, 0.138].map((zEar, i) => (
                <mesh key={i} position={[-0.01, 0.0, zEar]}>
                  <boxGeometry args={[0.045, 0.075, 0.03]} />
                  <meshStandardMaterial color="#d29b7a" roughness={0.55} />
                </mesh>
              ))}

              {/* 3D Nose Bridge */}
              <mesh position={[0.145, 0.0, 0]}>
                <boxGeometry args={[0.045, 0.075, 0.042]} />
                <meshStandardMaterial color="#d29a78" roughness={0.52} />
              </mesh>

              {/* Eyes (white sclera + dark iris/pupil) & Eyebrows */}
              {[-0.062, 0.062].map((zEye, i) => (
                <group key={i} position={[0.136, 0.045, zEye]}>
                  <mesh>
                    <boxGeometry args={[0.012, 0.036, 0.052]} />
                    <meshStandardMaterial color="#f8fafc" roughness={0.25} />
                  </mesh>
                  <mesh position={[0.005, 0, 0]}>
                    <boxGeometry args={[0.01, 0.028, 0.026]} />
                    <meshStandardMaterial color="#1c120c" roughness={0.2} />
                  </mesh>
                  {/* Eyebrow */}
                  <mesh position={[0.004, 0.032, 0]}>
                    <boxGeometry args={[0.014, 0.014, 0.058]} />
                    <meshStandardMaterial color="#23130b" roughness={0.65} />
                  </mesh>
                </group>
              ))}

              {/* Full Chestnut-Dark Brown Beard, Jawline, Sideburns & Mustache (matching reference!) */}
              {/* Lower chin & jaw beard */}
              <mesh position={[0.035, -0.115, 0]}>
                <boxGeometry args={[0.225, 0.095, 0.272]} />
                <meshStandardMaterial color="#26140b" roughness={0.75} />
              </mesh>
              {/* Sideburns connecting hair to beard */}
              {[-0.134, 0.134].map((zSide, i) => (
                <mesh key={i} position={[0.02, -0.02, zSide]}>
                  <boxGeometry args={[0.12, 0.14, 0.016]} />
                  <meshStandardMaterial color="#26140b" roughness={0.75} />
                </mesh>
              ))}
              {/* Mustache above mouth */}
              <mesh position={[0.14, -0.055, 0]}>
                <boxGeometry args={[0.022, 0.026, 0.115]} />
                <meshStandardMaterial color="#23120a" roughness={0.75} />
              </mesh>
              {/* Subtle mouth line inside beard */}
              <mesh position={[0.141, -0.082, 0]}>
                <boxGeometry args={[0.018, 0.016, 0.068]} />
                <meshStandardMaterial color="#9f5f4b" roughness={0.5} />
              </mesh>

              {/* Sculpted Dark Brown Hair: Swept-up Quiff/Pompadour in front + Tapered Back Hair */}
              {/* Top crown hair */}
              <mesh position={[-0.005, 0.165, 0]} castShadow>
                <boxGeometry args={[0.295, 0.075, 0.28]} />
                <meshStandardMaterial color="#23130a" roughness={0.68} />
              </mesh>
              {/* Front swept-up quiff */}
              <mesh position={[0.095, 0.19, 0]} rotation={[0, 0, -0.15]} castShadow>
                <boxGeometry args={[0.12, 0.08, 0.255]} />
                <meshStandardMaterial color="#2a170d" roughness={0.64} />
              </mesh>
              {/* Back of head hair descending neatly to nape (matching 2nd reference image!) */}
              <mesh position={[-0.128, 0.015, 0]} castShadow>
                <boxGeometry args={[0.055, 0.28, 0.27]} />
                <meshStandardMaterial color="#211109" roughness={0.7} />
              </mesh>
              {/* Upper side hair panels */}
              {[-0.136, 0.136].map((zHair, i) => (
                <mesh key={i} position={[-0.02, 0.09, zHair]}>
                  <boxGeometry args={[0.24, 0.12, 0.02]} />
                  <meshStandardMaterial color="#23130a" roughness={0.7} />
                </mesh>
              ))}

              <HatAttachment hatId={hatId} accentColor={playerColor} yOffset={0.07} />
            </group>
          ) : isSanta ? (
            <group position={[0, 1.32, 0]}>
              {/* Warm Rosy Santa Head */}
              <mesh castShadow>
                <boxGeometry args={[0.28, 0.29, 0.28]} />
                <meshStandardMaterial color="#e5b293" roughness={0.52} />
              </mesh>
              {/* Cheerful round rosy nose & cheeks */}
              <mesh position={[0.15, -0.005, 0]}>
                <sphereGeometry args={[0.036, 10, 10]} />
                <meshStandardMaterial color="#e07a68" roughness={0.48} />
              </mesh>
              {[-0.088, 0.088].map((zCheek, i) => (
                <mesh key={i} position={[0.138, -0.015, zCheek]}>
                  <boxGeometry args={[0.012, 0.035, 0.05]} />
                  <meshStandardMaterial color="#f48c84" roughness={0.55} />
                </mesh>
              ))}
              {/* Eyes + Snow-White Bushy Eyebrows */}
              {[-0.062, 0.062].map((zEye, i) => (
                <group key={i} position={[0.142, 0.045, zEye]}>
                  <mesh>
                    <boxGeometry args={[0.012, 0.034, 0.048]} />
                    <meshStandardMaterial color="#ffffff" roughness={0.25} />
                  </mesh>
                  <mesh position={[0.005, 0, 0]}>
                    <boxGeometry args={[0.01, 0.026, 0.026]} />
                    <meshStandardMaterial color="#1e293b" roughness={0.2} />
                  </mesh>
                  <mesh position={[0.008, 0.034, 0]}>
                    <boxGeometry args={[0.024, 0.022, 0.066]} />
                    <meshStandardMaterial color="#ffffff" roughness={0.85} />
                  </mesh>
                </group>
              ))}
              {/* White back & side hair */}
              <mesh position={[-0.13, 0.0, 0]}>
                <boxGeometry args={[0.05, 0.26, 0.29]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.85} />
              </mesh>

              {/* BIG SCULPTED FLUFFY 3D WHITE SANTA BEARD & MUSTACHE */}
              {/* Upper jaw & cheek beard */}
              <mesh position={[0.05, -0.095, 0]} castShadow>
                <boxGeometry args={[0.24, 0.12, 0.305]} />
                <meshStandardMaterial color="#ffffff" roughness={0.85} />
              </mesh>
              {/* Full cascading lower chest beard */}
              <mesh position={[0.105, -0.185, 0]} castShadow>
                <boxGeometry args={[0.18, 0.13, 0.245]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.85} />
              </mesh>
              <mesh position={[0.12, -0.255, 0]} castShadow>
                <boxGeometry args={[0.13, 0.08, 0.17]} />
                <meshStandardMaterial color="#f1f5f9" roughness={0.85} />
              </mesh>
              {/* Curled white mustache wings */}
              {[-0.048, 0.048].map((zM, i) => (
                <mesh
                  key={i}
                  position={[0.158, -0.045, zM]}
                  rotation={[zM > 0 ? 0.18 : -0.18, 0, 0]}
                >
                  <boxGeometry args={[0.03, 0.034, 0.095]} />
                  <meshStandardMaterial color="#ffffff" roughness={0.8} />
                </mesh>
              ))}

              {/* Classic 3D Red & White Santa Hat with Pom-Pom (unless overridden by a custom shop hat) */}
              {!hatId || hatId === 'hat_none' ? (
                <group position={[0, 0.145, 0]}>
                  {/* Fluffy white fur brim */}
                  <mesh castShadow>
                    <boxGeometry args={[0.325, 0.075, 0.325]} />
                    <meshStandardMaterial color="#ffffff" roughness={0.88} />
                  </mesh>
                  {/* Angled festive red velvet hat cone tilting backward */}
                  <mesh position={[-0.04, 0.13, -0.02]} rotation={[0.15, 0, 0.42]} castShadow>
                    <coneGeometry args={[0.175, 0.28, 12]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.68} />
                  </mesh>
                  {/* Drooping tip + fluffy white Pom-Pom */}
                  <mesh position={[-0.14, 0.22, -0.05]} rotation={[0.25, 0, 0.95]}>
                    <coneGeometry args={[0.08, 0.14, 10]} />
                    <meshStandardMaterial color="#b91c1c" roughness={0.68} />
                  </mesh>
                  <mesh position={[-0.205, 0.245, -0.07]} castShadow>
                    <sphereGeometry args={[0.062, 12, 12]} />
                    <meshStandardMaterial color="#ffffff" roughness={0.9} />
                  </mesh>
                </group>
              ) : (
                <HatAttachment hatId={hatId} accentColor={playerColor} yOffset={0.02} />
              )}
            </group>
          ) : isPedimeYa ? (
            <group position={[0, 1.32, 0]}>
              {/* Neck */}
              <mesh position={[-0.01, -0.15, 0]}>
                <cylinderGeometry args={[0.09, 0.105, 0.12, 10]} />
                <meshStandardMaterial color="#d49e7d" roughness={0.55} />
              </mesh>
              {/* Rider Face */}
              <mesh castShadow>
                <boxGeometry args={[0.27, 0.28, 0.26]} />
                <meshStandardMaterial color="#dba685" roughness={0.52} />
              </mesh>
              {/* Eyes & Brows */}
              {[-0.058, 0.058].map((zEye, i) => (
                <group key={i} position={[0.136, 0.03, zEye]}>
                  <mesh>
                    <boxGeometry args={[0.012, 0.034, 0.048]} />
                    <meshStandardMaterial color="#ffffff" roughness={0.25} />
                  </mesh>
                  <mesh position={[0.005, 0, 0]}>
                    <boxGeometry args={[0.01, 0.026, 0.024]} />
                    <meshStandardMaterial color="#171717" roughness={0.2} />
                  </mesh>
                </group>
              ))}
              <mesh position={[0.142, -0.01, 0]}>
                <boxGeometry args={[0.038, 0.06, 0.038]} />
                <meshStandardMaterial color="#cf9674" roughness={0.52} />
              </mesh>

              {/* Open-Face Magenta-Red Moto Delivery Helmet (swaps cleanly if custom hat equipped) */}
              {!hatId || hatId === 'hat_none' ? (
                <group>
                  {/* Top & Back Helmet Shell */}
                  <mesh position={[-0.015, 0.075, 0]} castShadow>
                    <boxGeometry args={[0.315, 0.19, 0.305]} />
                    <meshStandardMaterial color="#fa164b" roughness={0.25} metalness={0.2} />
                  </mesh>
                  <mesh position={[-0.11, -0.03, 0]} castShadow>
                    <boxGeometry args={[0.13, 0.22, 0.305]} />
                    <meshStandardMaterial color="#e11d48" roughness={0.28} metalness={0.2} />
                  </mesh>
                  {/* Side cheek helmet pads + black chin strap */}
                  {[-0.145, 0.145].map((zPad, i) => (
                    <mesh key={i} position={[-0.01, -0.03, zPad]}>
                      <boxGeometry args={[0.18, 0.19, 0.03]} />
                      <meshStandardMaterial color="#fa164b" roughness={0.28} />
                    </mesh>
                  ))}
                  {/* Raised Tinted Wind Visor Shield on Front of Helmet */}
                  <mesh position={[0.155, 0.11, 0]} rotation={[0, 0, -0.22]}>
                    <boxGeometry args={[0.04, 0.085, 0.295]} />
                    <meshStandardMaterial
                      color="#0f172a"
                      metalness={0.85}
                      roughness={0.12}
                    />
                  </mesh>
                  {/* White stripe on top of helmet */}
                  <mesh position={[-0.01, 0.173, 0]}>
                    <boxGeometry args={[0.29, 0.012, 0.06]} />
                    <meshStandardMaterial color="#ffffff" roughness={0.3} />
                  </mesh>
                </group>
              ) : (
                <HatAttachment hatId={hatId} accentColor={playerColor} yOffset={0.02} />
              )}
            </group>
          ) : isAgent ? (
            <group position={[0, 1.31, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.28, 0.29, 0.28]} />
                <meshStandardMaterial color="#e0ac8b" roughness={0.5} />
              </mesh>
              {/* Slick dark hair */}
              <mesh position={[-0.01, 0.15, 0]}>
                <boxGeometry args={[0.29, 0.06, 0.29]} />
                <meshStandardMaterial color="#171717" roughness={0.45} />
              </mesh>
              <mesh position={[-0.13, 0.02, 0]}>
                <boxGeometry args={[0.04, 0.25, 0.285]} />
                <meshStandardMaterial color="#171717" roughness={0.45} />
              </mesh>
              {/* Black Sunglasses */}
              <mesh position={[0.145, 0.03, 0]}>
                <boxGeometry args={[0.03, 0.07, 0.25]} />
                <meshStandardMaterial color="#020617" metalness={0.9} roughness={0.1} />
              </mesh>
              <HatAttachment hatId={hatId} accentColor={playerColor} yOffset={0.03} />
            </group>
          ) : isNinja ? (
            <group position={[0, 1.31, 0]}>
              {/* Black ninja hood & mask */}
              <mesh castShadow>
                <boxGeometry args={[0.29, 0.3, 0.29]} />
                <meshStandardMaterial color="#0f111a" roughness={0.62} />
              </mesh>
              {/* Exposed eye slit */}
              <mesh position={[0.146, 0.03, 0]}>
                <boxGeometry args={[0.015, 0.065, 0.22]} />
                <meshStandardMaterial color="#dba685" roughness={0.5} />
              </mesh>
              {[-0.055, 0.055].map((zE, idx) => (
                <mesh key={idx} position={[0.154, 0.03, zE]}>
                  <boxGeometry args={[0.01, 0.026, 0.036]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
              ))}
              {/* Red ninja headband + trailing tails in back (-X) */}
              <mesh position={[0, 0.09, 0]}>
                <boxGeometry args={[0.305, 0.05, 0.305]} />
                <meshStandardMaterial color="#dc2626" roughness={0.45} />
              </mesh>
              <mesh position={[-0.22, 0.05, 0.05]} rotation={[0.2, 0.25, 0.35]}>
                <boxGeometry args={[0.18, 0.035, 0.04]} />
                <meshStandardMaterial color="#dc2626" roughness={0.5} />
              </mesh>
              <HatAttachment hatId={hatId} accentColor={playerColor} yOffset={0.02} />
            </group>
          ) : (
            <group position={[0, 1.3, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.3, 0.3, 0.3]} />
                <meshStandardMaterial
                  color={pal.secondary}
                  roughness={pal.roughness}
                  metalness={pal.metalness}
                />
              </mesh>
              <mesh position={[0.152, 0.02, 0]}>
                <boxGeometry args={[0.04, 0.11, 0.24]} />
                <meshStandardMaterial
                  color={trimColor}
                  emissive={trimColor}
                  emissiveIntensity={1.9}
                  toneMapped={false}
                />
              </mesh>
              <HatAttachment hatId={hatId} accentColor={trimColor} yOffset={0} />
            </group>
          )}
        </>
      )}

      {/* ================= ARMS & HANDS (always visible, including in POV!) ================= */}
      {/* RIGHT ARM + HAND */}
      <group position={[0.08, 1.0, 0.25]}>
        <mesh position={[0.2, -0.05, -0.06]} rotation={[0, 0.25, 0]}>
          <boxGeometry args={[0.42, 0.125, 0.125]} />
          <meshStandardMaterial
            color={
              isSanta
                ? '#dc2626'
                : isPedimeYa
                  ? '#f21549'
                  : isMessi || isAgent
                    ? '#090b10'
                    : isNinja
                      ? '#11131c'
                      : pal.secondary
            }
            roughness={isHuman ? 0.55 : pal.roughness}
            metalness={isHuman ? 0.1 : pal.metalness}
          />
        </mesh>
        {isSanta && (
          <mesh position={[0.35, -0.07, -0.11]} rotation={[0, 0.25, 0]}>
            <boxGeometry args={[0.08, 0.145, 0.145]} />
            <meshStandardMaterial color="#ffffff" roughness={0.85} />
          </mesh>
        )}
        <mesh position={[0.42, -0.08, -0.14]}>
          <boxGeometry args={[0.12, 0.12, 0.12]} />
          <meshStandardMaterial
            color={
              isSanta || isPedimeYa
                ? '#111827'
                : isHuman
                  ? '#dba685'
                  : pal.armor
            }
            roughness={isHuman ? 0.5 : pal.roughness}
            metalness={isHuman ? 0.05 : pal.metalness}
          />
        </mesh>
      </group>

      {/* LEFT ARM + SUPPORT HAND */}
      <group position={[0.08, 1.0, -0.25]}>
        <mesh position={[0.2, -0.06, 0.16]} rotation={[0, -0.45, 0]}>
          <boxGeometry args={[0.44, 0.125, 0.125]} />
          <meshStandardMaterial
            color={
              isSanta
                ? '#dc2626'
                : isPedimeYa
                  ? '#f21549'
                  : isMessi || isAgent
                    ? '#090b10'
                    : isNinja
                      ? '#11131c'
                      : pal.secondary
            }
            roughness={isHuman ? 0.55 : pal.roughness}
            metalness={isHuman ? 0.1 : pal.metalness}
          />
        </mesh>
        {isSanta && (
          <mesh position={[0.33, -0.075, 0.25]} rotation={[0, -0.45, 0]}>
            <boxGeometry args={[0.08, 0.145, 0.145]} />
            <meshStandardMaterial color="#ffffff" roughness={0.85} />
          </mesh>
        )}
        <mesh position={[0.39, -0.08, 0.31]}>
          <boxGeometry args={[0.11, 0.11, 0.11]} />
          <meshStandardMaterial
            color={
              isSanta || isPedimeYa
                ? '#111827'
                : isHuman
                  ? '#dba685'
                  : pal.armor
            }
            roughness={isHuman ? 0.5 : pal.roughness}
            metalness={isHuman ? 0.05 : pal.metalness}
          />
        </mesh>
      </group>
    </>
  );
}
