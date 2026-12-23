'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Flame, Loader2, ShieldAlert, Users, XCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { RankBadge } from '@/components/ranked/RankBadge';
import type { RankTier } from '@/lib/supabase/types';

interface RankedQueueCardProps {
  userId: string;
  rankedSummary?: {
    tier: RankTier;
    division: number | null;
    lp: number;
    placementGamesLeft: number;
    wins: number;
    losses: number;
  } | null;
}

const RANKED_PLAYER_OPTIONS = [3, 4, 5, 6, 7, 8] as const;

async function callRankedQueue(
  action: 'join' | 'poll' | 'leave',
  targetPlayers?: number
) {
  const res = await fetch('/api/ranked/queue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, targetPlayers }),
  });
  return res.json();
}

export function RankedQueueCard({ userId, rankedSummary }: RankedQueueCardProps) {
  const router = useRouter();
  const [targetPlayers, setTargetPlayers] = useState<number>(3);
  const [inQueue, setInQueue] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [windowMmr, setWindowMmr] = useState(120);
  const [queueSize, setQueueSize] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!inQueue) return;

    let cancelled = false;

    const timer = setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        setWindowMmr(Math.min(800, 120 + Math.floor(next / 8) * 90));
        return next;
      });
    }, 1000);

    // Fast 1.8s authoritative poll to expand window and pair with anyone else searching
    const poll = setInterval(async () => {
      try {
        const data = await callRankedQueue('poll', targetPlayers);
        if (cancelled) return;
        if (typeof data?.queueSize === 'number') {
          setQueueSize(data.queueSize);
        }
        if (data?.matched && data?.roomCode) {
          setInQueue(false);
          router.push(`/room/${data.roomCode}`);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 1800);

    // Instant Realtime notification when another player pairs with us
    const supabase = createClient();
    const channel = supabase
      .channel(`ranked-user:${userId}`)
      .on('broadcast', { event: 'match_found' }, ({ payload }) => {
        if (!cancelled && payload?.roomCode) {
          setInQueue(false);
          router.push(`/room/${payload.roomCode}`);
        }
      })
      .subscribe();

    // Remove player from queue if they close the tab while searching
    const handlePageHide = () => {
      fetch('/api/ranked/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'leave' }),
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', handlePageHide);
      clearInterval(timer);
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [inQueue, router, targetPlayers, userId]);

  async function handleJoinQueue() {
    setLoading(true);
    setError(null);
    try {
      const data = await callRankedQueue('join', targetPlayers);

      if (data?.error) {
        setError(data.error);
        return;
      }

      if (data?.matched && data?.roomCode) {
        router.push(`/room/${data.roomCode}`);
        return;
      }

      setElapsedSec(0);
      setWindowMmr(120);
      setQueueSize(data?.queueSize ?? 1);
      setInQueue(true);
    } catch {
      setError('No se pudo conectar con la cola Ranked.');
    } finally {
      setLoading(false);
    }
  }

  async function handleLeaveQueue() {
    setLoading(true);
    try {
      await callRankedQueue('leave');
    } finally {
      setInQueue(false);
      setElapsedSec(0);
      setLoading(false);
    }
  }

  const tier = rankedSummary?.tier ?? 'unranked';
  const placementDone = 10 - (rankedSummary?.placementGamesLeft ?? 10);

  return (
    <div className="rounded-2xl border border-rose-500/35 bg-gradient-to-br from-[#140c1f] via-[#0d1226] to-[#0a1020] p-4 sm:p-5 shadow-[0_0_35px_rgba(255,42,109,0.16)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/35 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-rose-300">
            <Flame className="h-3 w-3" />
            MODO RANKED · TEMPORADA 1
          </span>
          <h2 className="mt-2 text-lg font-black text-white">
            Cola Competitiva (MMR)
          </h2>
          <p className="text-xs text-slate-400">
            Matchmaking automático por habilidad (3 a 8 jugadores · anti-fraude de ELO). Ganá LP y escalá hasta Diamante Rojo.
          </p>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 rounded-xl border border-white/10 bg-[#070b18]/80 px-3.5 py-2.5 shrink-0">
          <RankBadge
            tier={tier}
            division={rankedSummary?.division ?? null}
            lp={tier !== 'unranked' ? rankedSummary?.lp : undefined}
            size="sm"
          />
          {tier === 'unranked' && (
            <span className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[11px] font-black text-amber-200">
              {placementDone}/10 ubic.
            </span>
          )}
        </div>
      </div>

      {inQueue ? (
        <div className="rounded-xl border border-cyan-400/30 bg-cyan-400/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-cyan-300 shrink-0" />
            <div>
              <p className="text-sm font-black text-white">
                Buscando partida Ranked ({targetPlayers} jugadores)... {elapsedSec}s
              </p>
              <p className="text-[11px] text-cyan-200/80">
                En cola ({targetPlayers} jug.): {queueSize}/{targetPlayers} · Ventana MMR: ±{windowMmr}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLeaveQueue}
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
          >
            <XCircle className="h-4 w-4" />
            Cancelar
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-white/10 bg-[#070b18]/75 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200">
                <Users className="h-3.5 w-3.5 text-rose-400" />
                Cantidad de jugadores para la partida:
              </span>
              <span className="text-[10px] font-semibold text-amber-300/90">
                Mínimo 3 jugadores (anti-fraude de ELO)
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {RANKED_PLAYER_OPTIONS.map((count) => {
                const selected = targetPlayers === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setTargetPlayers(count)}
                    className={`rounded-xl border py-2 text-xs font-black transition-all cursor-pointer ${
                      selected
                        ? 'border-rose-400 bg-rose-500/25 text-white shadow-[0_0_15px_rgba(244,63,94,0.35)]'
                        : 'border-white/10 bg-slate-950/60 text-slate-400 hover:border-rose-400/40 hover:text-slate-200'
                    }`}
                  >
                    {count} jug.
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleJoinQueue}
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 via-pink-500 to-amber-400 px-4 py-3 text-sm font-black tracking-wide text-slate-950 shadow-[0_0_25px_rgba(255,42,109,0.35)] hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Flame className="h-4 w-4" />
            )}
            BUSCAR PARTIDA RANKED ({targetPlayers} JUGADORES)
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
