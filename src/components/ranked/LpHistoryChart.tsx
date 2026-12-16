'use client';

interface HistoryPoint {
  absolute_rating: number;
  lp: number;
  tier: string;
  created_at: string;
}

export function LpHistoryChart({ history }: { history: HistoryPoint[] }) {
  if (!history || history.length < 2) {
    return (
      <div className="rounded-xl border border-dashed border-white/10 bg-[#070b18]/60 p-6 text-center text-xs text-slate-500">
        Jugá al menos 2 partidas Ranked para ver tu curva de evolución de LP.
      </div>
    );
  }

  const ordered = [...history].reverse().slice(-20);
  const ratings = ordered.map((h) => h.absolute_rating);
  const minR = Math.min(...ratings) - 20;
  const maxR = Math.max(...ratings) + 20;
  const span = Math.max(40, maxR - minR);

  const width = 520;
  const height = 140;
  const padX = 16;
  const padY = 16;

  const points = ordered.map((h, i) => {
    const x = padX + (i / (ordered.length - 1)) * (width - padX * 2);
    const y = height - padY - ((h.absolute_rating - minR) / span) * (height - padY * 2);
    return { x, y, ...h };
  });

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div className="w-full overflow-hidden rounded-xl border border-white/10 bg-[#070b18] p-3">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-36 w-full">
        <defs>
          <linearGradient id="lp-line-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#3b82f6" />
            <stop offset="100%" stopColor="#00e5ff" />
          </linearGradient>
        </defs>

        <polyline
          fill="none"
          stroke="url(#lp-line-grad)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />

        {points.map((p, idx) => (
          <circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r="4"
            fill="#00e5ff"
            stroke="#060913"
            strokeWidth="2"
          />
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] font-mono text-slate-400">
        <span>Min: {Math.min(...ratings)} pts</span>
        <span>Últimas {ordered.length} partidas Ranked</span>
        <span>Max: {Math.max(...ratings)} pts</span>
      </div>
    </div>
  );
}
