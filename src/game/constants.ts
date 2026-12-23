export const GAME_CONSTANTS = {
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 8,
  DEFAULT_PLAYERS: 3,
  SHOW_PHASE_SECONDS: 4,
  HIDE_PHASE_SECONDS: 7,
  REVEAL_PHASE_SECONDS: 4.5,
  DISCONNECT_TIMEOUT_SECONDS: 15,
  ARENA_OUTER_RADIUS: 21,
  ARENA_RINGS: 5,
  ARENA_SIDES: 8,
  HITBOX_RADIUS: 0.65,
  PLAYER_SPEED: 6.5,
  LASER_LENGTH: 58,
  LAVA_SURFACE_Y: -18,
  CHARACTER_SCALE: 1.26,
} as const;

export const AVATAR_PRESETS = [
  { id: 'cyan-prism', label: 'Prisma Cyan', color: '#00E5FF', glyph: '◈' },
  { id: 'cobalt-cage', label: 'Octágono Azul', color: '#3B66F5', glyph: '⬡' },
  { id: 'crimson-beam', label: 'Láser Carmesí', color: '#FF2A6D', glyph: '✦' },
  { id: 'violet-void', label: 'Obsidiana', color: '#A855F7', glyph: '❖' },
  { id: 'emerald-pulse', label: 'Pulso Neón', color: '#10B981', glyph: '⬢' },
  { id: 'amber-strike', label: 'Solar', color: '#F59E0B', glyph: '▲' },
] as const;

export type AvatarId = (typeof AVATAR_PRESETS)[number]['id'];
