import { clampPointToOctagon } from '@/game/math/raycast';

export interface BotSnapshot {
  id: string;
  x: number;
  z: number;
  angle: number;
  alive: boolean;
  locked: boolean;
  targetMoveX: number;
  targetMoveZ: number;
  lockDelaySeconds: number;
  aimErrorOffset: number;
}

export function createBotPlan(
  botId: string,
  startX: number,
  startZ: number,
  activeRadius: number,
  hideSeconds: number
): BotSnapshot {
  const moveAngle = Math.random() * Math.PI * 2;
  const moveDist = Math.min(activeRadius * 0.45, 2.9 + Math.random() * 4.2);
  const clamped = clampPointToOctagon(
    startX + Math.cos(moveAngle) * moveDist,
    startZ + Math.sin(moveAngle) * moveDist,
    activeRadius,
    0.9
  );

  return {
    id: botId,
    x: startX,
    z: startZ,
    angle: Math.atan2(-startZ, -startX),
    alive: true,
    locked: false,
    targetMoveX: clamped.x,
    targetMoveZ: clamped.z,
    lockDelaySeconds: Math.min(hideSeconds - 1.2, 2.2 + Math.random() * 5.2),
    aimErrorOffset: (Math.random() - 0.5) * 0.24,
  };
}

export function stepBotDuringHide(
  bot: BotSnapshot,
  ghostTargets: Array<{ id: string; x: number; z: number }>,
  dt: number,
  elapsedHide: number,
  activeRadius: number,
  speed: number,
  _powerUpTargets: Array<{ x: number; z: number }> = []
): BotSnapshot {
  if (!bot.alive || bot.locked) return bot;

  let { x, z, angle } = bot;
  const dx = bot.targetMoveX - x;
  const dz = bot.targetMoveZ - z;
  const dist = Math.hypot(dx, dz);

  if (dist > 0.12) {
    const step = Math.min(dist, speed * 0.78 * dt);
    const next = clampPointToOctagon(
      x + (dx / dist) * step,
      z + (dz / dist) * step,
      activeRadius,
      0.85
    );
    x = next.x;
    z = next.z;
  }

  // Power-ups are hidden during HIDE, so bots aim fairly at last-seen ghost rivals just like human players
  const rivals = ghostTargets.filter((g) => g.id !== bot.id);
  if (rivals.length > 0) {
    rivals.sort(
      (a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)
    );
    const chosen = rivals[0];
    const desired = Math.atan2(chosen.z - z, chosen.x - x) + bot.aimErrorOffset;
    angle = desired;
  }

  const shouldLock = elapsedHide >= bot.lockDelaySeconds;

  return {
    ...bot,
    x,
    z,
    angle,
    locked: shouldLock,
  };
}
