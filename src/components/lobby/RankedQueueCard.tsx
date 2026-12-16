'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Flame, Loader2, ShieldAlert, XCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface RankedQueueCardProps {
  userId: string;
}

async function callRankedQueue(action: 'join' | 'poll' | 'leave') {
  // Try Supabase Edge Function first; fall back to Next.js authoritative API route
  try {
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke('ranked_queue_join', {
      body: { action },
    });
    if (!error && data) return data;
  } catch {
    // Fallback below
  }

  const res = await fetch('/api/ranked/queue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  });
  return res.json();
}

export function RankedQueueCard({ userId }: RankedQueueCardProps) {
  const router = useRouter();
  const [inQueue, setInQueue] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [windowMmr, setWindowMmr] = useState(100);
  const [queueSize, setQueueSize] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!inQueue) return;

    const timer = setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        setWindowMmr(Math.min(500, 100 + Math.floor(next / 10) * 75));
        return next;
      });
    }, 1000);

    // Poll every 2.5s to expand window and pair with anyone else searching
    const poll = setInterval(async () => {
      try {
        const data = await callRankedQueue('poll');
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
    }, 2500);

    // Instant Realtime notification when another player pairs with us
    const supabase = createClient();
    const channel = supabase
      .channel(`ranked-user:${userId}`)
      .on('broadcast', { event: 'match_found' }, ({ payload }) => {
        if (payload?.roomCode) {
          setInQueue(false);
          router.push(`/room/${payload.roomCode}`);
        }
      })
      .subscribe();

    return () => {
      clearInterval(timer);
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [inQueue, router, userId]);

  async function handleJoinQueue() {
    setLoading(true);
    setError(null);
    try {
      const data = await callRankedQueue('join');

      if (data?.error) {
        setError(data.error);
        return;
      }

      if (data?.matched && data?.roomCode) {
        router.push(`/room/${data.roomCode}`);
        return;
      }

      setElapsedSec(0);
      setWindowMmr(100);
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

  return (
    <div className="rounded-2xl border border-rose-500/35 bg-gradient-to-br from-[#140c1f] via-[#0d1226] to-[#0a1020] p-5 shadow-[0_0_35px_rgba(255,42,109,0.16)] space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/35 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-rose-300">
            <Flame className="h-3 w-3" />
            MODO RANKED · TEMPORADA 1
          </span>
          <h2 className="mt-2 text-lg font-black text-white">
            Cola Competitiva (MMR)
          </h2>
          <p className="text-xs text-slate-400">
            Te empareja automáticamente con otros jugadores que aprieten &ldquo;Buscar partida&rdquo; (2 a 8 jugadores).
          </p>
        </div>
      </div>

      {inQueue ? (
        <div className="rounded-xl border border-cyan-400/30 bg-cyan-400/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-cyan-300" />
            <div>
              <p className="text-sm font-black text-white">
                Buscando rival en cola... {elapsedSec}s
              </p>
              <p className="text-[11px] text-cyan-200/80">
                En cola compatibles: {queueSize} · Ventana MMR: ±{windowMmr}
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
          BUSCAR PARTIDA RANKED
        </button>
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
