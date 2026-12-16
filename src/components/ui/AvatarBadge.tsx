import { AVATAR_PRESETS } from '@/game/constants';

interface AvatarBadgeProps {
  avatar: string | null | undefined;
  username?: string | null;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'h-8 w-8 text-sm',
  md: 'h-11 w-11 text-lg',
  lg: 'h-16 w-16 text-2xl',
};

export function AvatarBadge({ avatar, username, size = 'md' }: AvatarBadgeProps) {
  const preset = AVATAR_PRESETS.find((item) => item.id === avatar);

  if (avatar && (avatar.startsWith('http://') || avatar.startsWith('https://'))) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatar}
        alt={username ?? 'Avatar'}
        className={`${SIZE_CLASSES[size]} rounded-xl object-cover ring-2 ring-cyan-400/50 bg-slate-900`}
      />
    );
  }

  const color = preset?.color ?? '#00E5FF';
  const glyph = preset?.glyph ?? (username ? username.charAt(0).toUpperCase() : '⬡');

  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-xl flex items-center justify-center font-bold border border-white/15 shadow-lg shrink-0`}
      style={{
        background: `radial-gradient(circle at 30% 30%, ${color}40, #0d1326 85%)`,
        color,
        boxShadow: `0 0 18px ${color}33`,
      }}
      aria-label={username ?? 'Avatar'}
    >
      {glyph}
    </div>
  );
}
