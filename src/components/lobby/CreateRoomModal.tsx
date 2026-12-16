'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Globe, Lock, Loader2, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { GAME_CONSTANTS } from '@/game/constants';

interface CreateRoomModalProps {
  userId: string;
  username: string;
  onClose: () => void;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function CreateRoomModal({ userId, username, onClose }: CreateRoomModalProps) {
  const router = useRouter();
  const [name, setName] = useState(`Arena de ${username}`);
  const [isPublic, setIsPublic] = useState(true);
  const [maxPlayers, setMaxPlayers] = useState<number>(GAME_CONSTANTS.DEFAULT_PLAYERS);
  const [hideSeconds, setHideSeconds] = useState<number>(GAME_CONSTANTS.HIDE_PHASE_SECONDS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const code = generateRoomCode();

      const { data: room, error: roomError } = await supabase
        .from('rooms')
        .insert({
          code,
          name: name.trim() || `Arena de ${username}`,
          is_public: isPublic,
          is_ranked: false,
          host_id: userId,
          max_players: maxPlayers,
          status: 'lobby',
          settings: {
            showSeconds: GAME_CONSTANTS.SHOW_PHASE_SECONDS,
            hideSeconds,
            hitboxRadius: GAME_CONSTANTS.HITBOX_RADIUS,
          },
        })
        .select('id, code')
        .single();

      if (roomError || !room) {
        setError(roomError?.message ?? 'No se pudo crear la sala.');
        return;
      }

      const { error: joinError } = await supabase.from('room_players').insert({
        room_id: room.id,
        user_id: userId,
        is_ready: false,
        is_alive: true,
      });

      if (joinError) {
        setError(joinError.message);
        return;
      }

      router.push(`/room/${room.code}`);
    } catch {
      setError('Error al crear la sala. Intentá de nuevo.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-blue-500/30 bg-[#0c1224] p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-black text-white">Crear Sala Casual</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="room-name" className="mb-1.5 block text-xs font-semibold text-slate-300">
              Nombre de la sala
            </label>
            <input
              id="room-name"
              type="text"
              required
              minLength={2}
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#070b18] px-3.5 py-2.5 text-sm text-white focus:border-cyan-400/60 focus:outline-none"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">
              Visibilidad
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition-colors cursor-pointer ${
                  isPublic
                    ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                    : 'border-white/10 bg-[#070b18] text-slate-400'
                }`}
              >
                <Globe className="h-4 w-4" />
                Pública
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition-colors cursor-pointer ${
                  !isPublic
                    ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                    : 'border-white/10 bg-[#070b18] text-slate-400'
                }`}
              >
                <Lock className="h-4 w-4" />
                Privada (código)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="max-players" className="mb-1.5 block text-xs font-semibold text-slate-300">
                Jugadores ({maxPlayers})
              </label>
              <input
                id="max-players"
                type="range"
                min={GAME_CONSTANTS.MIN_PLAYERS}
                max={GAME_CONSTANTS.MAX_PLAYERS}
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </div>

            <div>
              <label htmlFor="hide-seconds" className="mb-1.5 block text-xs font-semibold text-slate-300">
                Fase HIDE ({hideSeconds}s)
              </label>
              <input
                id="hide-seconds"
                type="range"
                min={6}
                max={20}
                value={hideSeconds}
                onChange={(e) => setHideSeconds(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Las salas personalizadas son siempre casuales (sin puntaje Ranked).
          </p>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-400 px-4 py-3 text-sm font-black text-slate-950 hover:brightness-110 disabled:opacity-60 cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Crear y entrar
          </button>
        </form>
      </div>
    </div>
  );
}
