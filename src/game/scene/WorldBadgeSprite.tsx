'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

interface WorldBadgeSpriteProps {
  text: string;
  position?: [number, number, number];
  borderColor?: string;
  bgColor?: string;
  textColor?: string;
  scale?: number;
}

/**
 * Pure WebGL billboarded badge sprite rendered via an offscreen 2D CanvasTexture.
 * - Eliminates @react-three/drei `<Html>` separate ReactDOM roots (fixing React 19 synchronous unmount race errors).
 * - Zero per-frame DOM CSS matrix recalculations (much faster on mobile devices).
 */
export function WorldBadgeSprite({
  text,
  position = [0, 0, 0],
  borderColor = 'rgba(255, 255, 255, 0.25)',
  bgColor = 'rgba(6, 11, 25, 0.88)',
  textColor = '#ffffff',
  scale = 1,
}: WorldBadgeSpriteProps) {
  const { texture, aspect } = useMemo(() => {
    const font = '900 26px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    let textWidth = text.length * 16;
    if (mCtx) {
      mCtx.font = font;
      textWidth = mCtx.measureText(text).width;
    }

    const padX = 28;
    const height = 56;
    const width = Math.max(96, Math.ceil(textWidth + padX * 2));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.clearRect(0, 0, width, height);

      const r = 16;
      const x = 3;
      const y = 3;
      const w = width - 6;
      const h = height - 6;

      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();

      ctx.fillStyle = bgColor;
      ctx.fill();

      ctx.lineWidth = 3;
      ctx.strokeStyle = borderColor;
      ctx.stroke();

      ctx.font = font;
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, width / 2, height / 2 + 1);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;

    return {
      texture: tex,
      aspect: width / height,
    };
  }, [bgColor, borderColor, text, textColor]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  const worldHeight = 0.44 * scale;
  const worldWidth = worldHeight * aspect;

  return (
    <sprite position={position} scale={[worldWidth, worldHeight, 1]} renderOrder={15}>
      <spriteMaterial
        map={texture}
        transparent
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </sprite>
  );
}
