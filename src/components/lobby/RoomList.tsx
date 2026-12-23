'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Users,
  ArrowRight,
  RefreshCw,
  Crosshair,
  KeyRound,
  Settings2,
  Loader2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { CreateRoomModal } from '@/components/lobby/CreateRoomModal';
import { GAME_CONSTANTS } from '@/game/constants';
import type { Room } from '@/lib/supabase/types';

interface RoomWithCount extends Room {
  player_count?: number;
}

interface RoomListProps {
  userId: string;
  username: string;
  initialRooms: RoomWithCount[];
}

export function RoomList({ userId, username, initialRooms }: RoomListProps) {
  const router = useRouter();
  const [rooms, setRooms] = useState<RoomWithCount[]>(initialRooms);
  const [showCreate, setShowCreate] = useState(false);
  const [creatingQuick, setCreatingQuick] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  async function fetchRooms() {
    setRefreshing(true);
    try {
      const res = await fetch('/api/rooms/public', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.rooms)) {
        setRooms(data.rooms as RoomWithCount[]);
      }
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    fetchRooms();
    const supabase = createClient();
    const channel = supabase
      .channel('public-lobby-rooms')
      .on('broadcast', { event: 'rooms_updated' }, () => {
        fetchRooms();
      })
      .subscribe();

    const poll = setInterval(() => {
      fetchRooms();
    }, 2500);

    return () => {
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, []);

  async function handleQuickCreatePublicRoom() {
    if (creatingQuick) return;
    setCreatingQuick(true);
    setJoinError(null);
    try {
      const res = await fetch('/api/rooms/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `Sala de ${username}`,
          isPublic: true,
          maxPlayers: GAME_CONSTANTS.DEFAULT_PLAYERS,
          hideSeconds: GAME_CONSTANTS.HIDE_PHASE_SECONDS,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.room?.code) {
        setJoinError(data?.error ?? 'No se pudo abrir la sala.');
        return;
      }
      router.push(`/room/${data.room.code}`);
    } catch {
      setJoinError('Error de red al abrir la sala.');
    } finally {
      setCreatingQuick(false);
    }
  }

  async function handleJoinByCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length < 4) {
      setJoinError('Ingresá un código válido.');
      return;
    }
    setJoinError(null);
    router.push(`/room/${cleaned}`);
  }

  return (
    <div className="space-y-4">
      {/* Live Public Rooms Card (Primary Join Flow - Zero WhatsApp Needed!) */}
      <div className="rounded-2xl border border-cyan-400/30 bg-[#0c1224]/90 p-5 shadow-[0_0_30px_rgba(0,229,255,0.1)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <Users className="h-4 w-4 text-cyan-300" />
              <h2 className="text-sm font-black uppercase tracking-wider text-white">
                Salas Abiertas en Vivo ({rooms.length})
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Creá una sala pública en 1 clic y cualquier jugador conectado entra directo desde acá.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleQuickCreatePublicRoom}
              disabled={creatingQuick}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow-[0_0_20px_rgba(0,229,255,0.3)] hover:brightness-110 disabled:opacity-60 cursor-pointer"
            >
              {creatingQuick ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4 stroke-[3]" />
              )}
              Crear Sala Rápida
            </button>

            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5 text-cyan-300" />
              Configurar
            </button>

            <button
              type="button"
              onClick={fetchRooms}
              disabled={refreshing}
              title="Actualizar salas"
              className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/5 p-2.5 text-slate-300 hover:text-white cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {rooms.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-[#070b18]/60 p-6 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-300">
              No hay salas abiertas esperando jugadores ahora mismo.
            </p>
            <p className="text-xs text-slate-500">
              Tocá <strong className="text-cyan-300">Crear Sala Rápida</strong> para que tu sala aparezca acá al instante para todos.
            </p>
          </div>
        ) : (
          <div className="grid gap-2.5">
            {rooms.map((room) => (
              <Link
                key={room.id}
                href={`/room/${room.code}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-cyan-400/35 bg-[#070b18] px-4 py-3.5 hover:border-cyan-300 hover:bg-[#0d1630] transition-all group"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase text-emerald-300">
                      ABIERTA
                    </span>
                    <p className="text-sm font-black text-white">{room.name}</p>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Código <span className="font-mono text-cyan-300">{room.code}</span> · Fase Oculto{' '}
                    {room.settings?.hideSeconds ?? GAME_CONSTANTS.HIDE_PHASE_SECONDS}s
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="rounded-lg bg-blue-600/25 px-2.5 py-1 text-xs font-black text-cyan-200">
                    {room.player_count ?? 1} / {room.max_players}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-xl bg-cyan-400 px-3 py-1.5 text-xs font-black text-slate-950 group-hover:brightness-110">
                    ENTRAR
                    <ArrowRight className="h-3.5 w-3.5 stroke-[3]" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Secondary Row: Join by Private Code + Practice vs Bots */}
      <div className="grid gap-3 sm:grid-cols-2">
        <form onSubmit={handleJoinByCode} className="flex gap-2">
          <div className="relative flex-1">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Unirse con código privado..."
              maxLength={10}
              className="h-full min-h-[44px] w-full rounded-2xl border border-white/15 bg-[#0c1224] pl-9 pr-3 text-xs font-mono font-bold uppercase text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-2xl border border-cyan-400/40 bg-cyan-400/15 px-4 text-xs font-black text-cyan-200 hover:bg-cyan-400/25 cursor-pointer"
          >
            Unirme
          </button>
        </form>

        <Link
          href="/practice"
          className="flex items-center justify-center gap-2 rounded-2xl border border-blue-500/35 bg-blue-600/15 px-4 py-3 text-sm font-bold text-blue-200 hover:bg-blue-600/25 transition-colors"
        >
          <Crosshair className="h-4 w-4 text-cyan-300" />
          Práctica 3D vs Bots
        </Link>
      </div>

      {joinError && <p className="text-xs text-rose-300">{joinError}</p>}

      {showCreate && (
        <CreateRoomModal
          userId={userId}
          username={username}
          onClose={() => setShowCreate(false)}
        />
      )}
    </div>
  );
}
