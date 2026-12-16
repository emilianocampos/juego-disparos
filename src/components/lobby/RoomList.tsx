'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Users, ArrowRight, RefreshCw, Crosshair, KeyRound } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { CreateRoomModal } from '@/components/lobby/CreateRoomModal';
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
  const [joinCode, setJoinCode] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  async function fetchRooms() {
    setRefreshing(true);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('rooms')
        .select('*, room_players(count)')
        .eq('is_public', true)
        .eq('is_ranked', false)
        .eq('status', 'lobby')
        .order('created_at', { ascending: false })
        .limit(20);

      if (data) {
        const mapped = data.map((r) => {
          const rp = (r as unknown as { room_players?: Array<{ count: number }> }).room_players;
          return {
            ...(r as Room),
            player_count: rp?.[0]?.count ?? 0,
          };
        });
        setRooms(mapped);
      }
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel('public-lobby-rooms')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rooms' },
        () => {
          fetchRooms();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_players' },
        () => {
          fetchRooms();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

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
    <div className="space-y-5">
      {/* Quick Actions Row */}
      <div className="grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-cyan-400 px-4 py-3.5 text-sm font-black text-slate-950 shadow-[0_0_25px_rgba(0,229,255,0.3)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
        >
          <Plus className="h-4 w-4 stroke-[3]" />
          Crear Sala
        </button>

        <form onSubmit={handleJoinByCode} className="flex gap-2">
          <div className="relative flex-1">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Código..."
              maxLength={10}
              className="h-full w-full rounded-2xl border border-white/15 bg-[#0c1224] pl-9 pr-3 text-xs font-mono font-bold uppercase text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-2xl border border-cyan-400/40 bg-cyan-400/15 px-3.5 text-xs font-black text-cyan-200 hover:bg-cyan-400/25 cursor-pointer"
          >
            Unirme
          </button>
        </form>

        <Link
          href="/practice"
          className="flex items-center justify-center gap-2 rounded-2xl border border-blue-500/35 bg-blue-600/15 px-4 py-3.5 text-sm font-bold text-blue-200 hover:bg-blue-600/25 transition-colors"
        >
          <Crosshair className="h-4 w-4 text-cyan-300" />
          Práctica 3D vs Bots
        </Link>
      </div>

      {joinError && (
        <p className="text-xs text-rose-300">{joinError}</p>
      )}

      {/* Public Rooms List */}
      <div className="rounded-2xl border border-white/10 bg-[#0c1224]/80 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-cyan-300" />
            <h2 className="text-sm font-black uppercase tracking-wider text-white">
              Salas Públicas en Tiempo Real
            </h2>
          </div>
          <button
            type="button"
            onClick={fetchRooms}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>

        {rooms.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-[#070b18]/60 p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-300">
              No hay salas públicas abiertas ahora mismo.
            </p>
            <p className="text-xs text-slate-500">
              Creá una sala nueva o probá la arena 3D en Práctica contra bots.
            </p>
          </div>
        ) : (
          <div className="grid gap-2.5">
            {rooms.map((room) => (
              <Link
                key={room.id}
                href={`/room/${room.code}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#070b18] px-4 py-3 hover:border-cyan-400/50 hover:bg-[#0d1429] transition-all"
              >
                <div>
                  <p className="text-sm font-bold text-white">{room.name}</p>
                  <p className="text-[11px] text-slate-400">
                    Código <span className="font-mono text-cyan-300">{room.code}</span> · HIDE{' '}
                    {room.settings?.hideSeconds ?? 12}s
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="rounded-lg bg-blue-600/20 px-2.5 py-1 text-xs font-bold text-cyan-200">
                    {room.player_count ?? 0} / {room.max_players}
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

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
