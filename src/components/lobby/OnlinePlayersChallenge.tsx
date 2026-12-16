'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Swords, MessageCircle, Wifi, Check, X, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { AvatarBadge } from '@/components/ui/AvatarBadge';
import { GAME_CONSTANTS } from '@/game/constants';

interface OnlineUser {
  userId: string;
  username: string;
  avatar: string | null;
}

interface IncomingChallenge {
  fromUserId: string;
  fromUsername: string;
  roomCode: string;
  roomName: string;
}

interface OnlinePlayersChallengeProps {
  currentUser: {
    id: string;
    username: string;
    avatar: string | null;
  };
}

function generateDuelCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '1V';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function OnlinePlayersChallenge({ currentUser }: OnlinePlayersChallengeProps) {
  const router = useRouter();
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [incoming, setIncoming] = useState<IncomingChallenge | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();

    // Global lobby presence so players see who else is connected
    const presenceChannel = supabase.channel('global-lobby-presence', {
      config: { presence: { key: currentUser.id } },
    });

    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const state = presenceChannel.presenceState<OnlineUser>();
        const list: OnlineUser[] = [];
        for (const [key, entries] of Object.entries(state)) {
          if (key === currentUser.id) continue;
          const first = entries[0];
          if (first) {
            list.push({
              userId: first.userId ?? key,
              username: first.username ?? 'Piloto',
              avatar: first.avatar ?? null,
            });
          }
        }
        setOnlineUsers(list);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({
            userId: currentUser.id,
            username: currentUser.username,
            avatar: currentUser.avatar,
          });
        }
      });

    // Personal incoming challenge listener
    const challengeChannel = supabase
      .channel(`user-challenges:${currentUser.id}`)
      .on('broadcast', { event: 'challenge_invite' }, ({ payload }) => {
        if (payload?.roomCode && payload?.fromUsername) {
          setIncoming(payload as IncomingChallenge);
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(presenceChannel);
      supabase.removeChannel(challengeChannel);
    };
  }, [currentUser.avatar, currentUser.id, currentUser.username]);

  async function createDuelRoom(targetLabel: string) {
    const supabase = createClient();
    const code = generateDuelCode();
    const roomName = `Duelo 1v1: ${currentUser.username} vs ${targetLabel}`;

    const { data: room, error: roomErr } = await supabase
      .from('rooms')
      .insert({
        code,
        name: roomName.slice(0, 40),
        is_public: false,
        is_ranked: false,
        host_id: currentUser.id,
        max_players: 2,
        status: 'lobby',
        settings: {
          showSeconds: GAME_CONSTANTS.SHOW_PHASE_SECONDS,
          hideSeconds: GAME_CONSTANTS.HIDE_PHASE_SECONDS,
          hitboxRadius: GAME_CONSTANTS.HITBOX_RADIUS,
        },
      })
      .select('id, code, name')
      .single();

    if (roomErr || !room) {
      throw new Error(roomErr?.message ?? 'No se pudo crear la sala de desafío.');
    }

    await supabase.from('room_players').insert({
      room_id: room.id,
      user_id: currentUser.id,
      is_ready: true,
      is_alive: true,
    });

    return room;
  }

  async function handleChallengeOnline(target: OnlineUser) {
    setBusyId(target.userId);
    setError(null);
    try {
      const room = await createDuelRoom(target.username);
      const supabase = createClient();

      // Send live real-time challenge popup to target user
      const targetCh = supabase.channel(`user-challenges:${target.userId}`);
      await targetCh.subscribe();
      await targetCh.send({
        type: 'broadcast',
        event: 'challenge_invite',
        payload: {
          fromUserId: currentUser.id,
          fromUsername: currentUser.username,
          roomCode: room.code,
          roomName: room.name,
        },
      });
      supabase.removeChannel(targetCh);

      router.push(`/room/${room.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al enviar el desafío.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleChallengeWhatsApp(targetName?: string) {
    const key = targetName ? `wa-${targetName}` : 'wa-any';
    setBusyId(key);
    setError(null);
    try {
      const room = await createDuelRoom(targetName ?? 'Rival');
      const duelUrl = `${window.location.origin}/room/${room.code}`;
      const greeting = targetName ? `¡Ey ${targetName}! ` : '';
      const msg = encodeURIComponent(
        `${greeting}⚔️ ¡Te desafío a un duelo 1v1 en OCTAGON LASER! ¿Te la bancás? Entrá directo acá: ${duelUrl} (Código: ${room.code})`
      );
      window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener,noreferrer');
      router.push(`/room/${room.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear el desafío por WhatsApp.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-2xl border border-emerald-500/25 bg-[#0c1224]/85 p-5 space-y-4">
      {/* Incoming live challenge notification */}
      {incoming && (
        <div className="rounded-xl border border-amber-400/60 bg-gradient-to-r from-amber-500/20 via-rose-500/15 to-cyan-500/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_0_25px_rgba(250,204,21,0.2)]">
          <div className="flex items-center gap-3">
            <Swords className="h-5 w-5 text-amber-300 shrink-0 animate-bounce" />
            <div>
              <p className="text-sm font-black text-white">
                ¡{incoming.fromUsername} te desafió a un 1v1!
              </p>
              <p className="text-[11px] text-amber-100/80">
                Sala privada · Código {incoming.roomCode}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => router.push(`/room/${incoming.roomCode}`)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:brightness-110 cursor-pointer"
            >
              <Check className="h-4 w-4 stroke-[3]" />
              Aceptar duelo
            </button>
            <button
              type="button"
              onClick={() => setIncoming(null)}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Rechazar
            </button>
          </div>
        </div>
      )}

      {/* Header + Quick WhatsApp 1v1 button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Wifi className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-black uppercase tracking-wider text-white">
              Desafiar Jugadores Online ({onlineUsers.length})
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Mandá un reto 1v1 directo en vivo o desafiá a un amigo por WhatsApp con link directo a la arena.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleChallengeWhatsApp()}
          disabled={busyId !== null}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-500/20 px-4 py-2.5 text-xs font-black text-emerald-200 hover:bg-emerald-500/30 transition-colors disabled:opacity-60 cursor-pointer shrink-0"
        >
          {busyId === 'wa-any' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <MessageCircle className="h-4 w-4" />
          )}
          Desafiar por WhatsApp
        </button>
      </div>

      {error && (
        <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </p>
      )}

      {/* Online players list */}
      {onlineUsers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 bg-[#070b18]/60 p-5 text-center text-xs text-slate-400">
          No hay otros jugadores conectados en el lobby ahora mismo. Usá{' '}
          <strong className="text-emerald-300">Desafiar por WhatsApp</strong> para invitar a un amigo al instante.
        </div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {onlineUsers.map((player) => (
            <div
              key={player.userId}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#070b18] px-3.5 py-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarBadge avatar={player.avatar} username={player.username} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">{player.username}</p>
                  <p className="text-[10px] font-semibold text-emerald-400">En línea</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleChallengeOnline(player)}
                  disabled={busyId !== null}
                  className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-blue-600 to-cyan-400 px-2.5 py-1.5 text-[11px] font-black text-slate-950 hover:brightness-110 disabled:opacity-60 cursor-pointer"
                >
                  {busyId === player.userId ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Swords className="h-3.5 w-3.5" />
                  )}
                  Desafiar
                </button>
                <button
                  type="button"
                  onClick={() => handleChallengeWhatsApp(player.username)}
                  disabled={busyId !== null}
                  title={`Desafiar a ${player.username} por WhatsApp`}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-60 cursor-pointer"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
