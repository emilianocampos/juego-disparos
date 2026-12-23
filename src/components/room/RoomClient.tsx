'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  Crown,
  Loader2,
  Play,
  Send,
  Settings2,
  Trophy,
  UserMinus,
  Wifi,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { AvatarBadge } from '@/components/ui/AvatarBadge';
import { RankBadge } from '@/components/ranked/RankBadge';
import { ShareInviteButton } from '@/components/lobby/ShareInviteButton';
import { ArenaCanvas } from '@/game/scene/ArenaCanvas';
import { GameHUD } from '@/components/hud/GameHUD';
import { TouchControls } from '@/components/hud/TouchControls';
import { RotateDeviceOverlay } from '@/components/hud/RotateDeviceOverlay';
import { useGameStore, type ArenaPlayer } from '@/game/store/useGameStore';
import type { Profile, Room } from '@/lib/supabase/types';
import type { RoundResolution } from '@/game/math/raycast';
import type { ArenaPowerUp, PlayerPowerState } from '@/game/powerups/powerUpTypes';
import type { RankedOutcomeSummary } from '@/lib/game/finalizeMatchServer';
import type { MatchCoinAwardSummary } from '@/lib/game/walletServer';

const PLAYER_COLORS = [
  '#00E5FF',
  '#FF2A6D',
  '#FACC15',
  '#A855F7',
  '#10B981',
  '#F97316',
  '#38BDF8',
  '#EC4899',
];

async function invokeAuthoritative(
  _edgeFn: string,
  apiPath: string,
  body: Record<string, unknown>
) {
  const res = await fetch(apiPath, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

export interface RoomMember {
  user_id: string;
  is_ready: boolean;
  is_alive: boolean;
  score_in_match: number;
  skinId?: string;
  hatId?: string;
  profile: {
    username: string | null;
    avatar: string | null;
  } | null;
}

interface RoomClientProps {
  initialRoom: Room;
  initialMembers: RoomMember[];
  currentUser: Profile;
}

interface NextRoundPayload {
  roundId: string;
  roundNumber: number;
  seed: number;
  activeRadius: number;
  spawns: Record<string, { x: number; z: number; angle: number }>;
  powerUps?: ArenaPowerUp[];
  playerBuffs?: Record<string, PlayerPowerState>;
  showEndsAtMs: number;
  hideEndsAtMs: number;
}

export function RoomClient({
  initialRoom,
  initialMembers,
  currentUser,
}: RoomClientProps) {
  const router = useRouter();
  const [room, setRoom] = useState<Room>(initialRoom);
  const [members, setMembers] = useState<RoomMember[]>(initialMembers);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set([currentUser.id]));
  const [starting, setStarting] = useState(false);
  const [togglingReady, setTogglingReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [myRankedOutcome, setMyRankedOutcome] = useState<RankedOutcomeSummary | null>(null);
  const [myCoinReward, setMyCoinReward] = useState<MatchCoinAwardSummary | null>(null);
  const [lobbyOnlineUsers, setLobbyOnlineUsers] = useState<
    Array<{ userId: string; username: string; avatar: string | null }>
  >([]);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());
  const rankedAutoReadySentRef = useRef(false);
  const membersRef = useRef<RoomMember[]>(initialMembers);
  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  const phase = useGameStore((s) => s.phase);
  const winnerId = useGameStore((s) => s.winnerId);
  const isTie = useGameStore((s) => s.isTie);
  const arenaPlayers = useGameStore((s) => s.players);

  const currentRoundIdRef = useRef<string | null>(null);
  const showEndsAtRef = useRef<number>(0);
  const hideEndsAtRef = useRef<number>(0);
  const pendingNextRoundRef = useRef<NextRoundPayload | null>(null);
  const resolveRequestedRef = useRef<string | null>(null);
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);
  const lastBroadcastPoseRef = useRef<{
    roundNumber: number;
    x: number;
    z: number;
    angle: number;
  }>({ roundNumber: -1, x: 0, z: 0, angle: 0 });

  const isHost = room.host_id === currentUser.id;
  const myMember = members.find((m) => m.user_id === currentUser.id);
  const readyCount = members.filter((m) => m.is_ready).length;
  const minPlayersToStart = room.is_ranked ? Math.max(3, room.max_players) : 2;
  const allReady = members.length >= minPlayersToStart && readyCount === members.length;
  const autoStartTriggeredRef = useRef(false);

  // Reset global game store when entering a lobby room or leaving the page
  useEffect(() => {
    if (initialRoom.status !== 'playing') {
      useGameStore.getState().initMatch({
        mode: 'online',
        localPlayerId: currentUser.id,
        seed: 1337,
        players: {},
        roundNumber: 1,
      });
    }
    return () => {
      useGameStore.getState().initMatch({
        mode: 'online',
        localPlayerId: currentUser.id,
        seed: 1337,
        players: {},
        roundNumber: 1,
      });
    };
  }, [currentUser.id, initialRoom.id, initialRoom.status]);

  const applyRoundStart = useCallback(
    (payload: NextRoundPayload, serverNowMs: number, memberList: RoomMember[]) => {
      const offset = serverNowMs - Date.now();
      useGameStore.getState().setClockOffsetMs(offset);

      currentRoundIdRef.current = payload.roundId;
      showEndsAtRef.current = payload.showEndsAtMs;
      hideEndsAtRef.current = payload.hideEndsAtMs;
      pendingNextRoundRef.current = null;
      resolveRequestedRef.current = null;

      const existing = useGameStore.getState().players;
      const nextPlayers: Record<string, ArenaPlayer> = {};

      memberList.forEach((m, idx) => {
        const spawn = payload.spawns[m.user_id];
        const prev = existing[m.user_id];
        const buffState = payload.playerBuffs?.[m.user_id];
        nextPlayers[m.user_id] = {
          id: m.user_id,
          username: m.profile?.username ?? 'Piloto',
          color: prev?.color ?? PLAYER_COLORS[idx % PLAYER_COLORS.length],
          x: spawn?.x ?? 0,
          z: spawn?.z ?? 0,
          angle: spawn?.angle ?? 0,
          alive: Boolean(spawn),
          locked: false,
          score: m.score_in_match,
          hasShield: Boolean(buffState?.hasShield),
          activeBuff: buffState?.activeBuff ?? null,
          skinId: m.skinId ?? prev?.skinId,
          hatId: m.hatId ?? prev?.hatId,
        };
      });

      if (payload.roundNumber === 1) {
        useGameStore.getState().initMatch({
          mode: 'online',
          localPlayerId: currentUser.id,
          seed: payload.seed,
          players: nextPlayers,
          roundNumber: 1,
        });
        useGameStore.getState().setPowerUps(payload.powerUps ?? []);
      } else {
        useGameStore.setState({
          roundNumber: payload.roundNumber,
          seed: payload.seed,
          players: nextPlayers,
          powerUps: payload.powerUps ?? [],
          lastResolution: null,
          slowMoActive: false,
        });
      }

      const serverNow = Date.now() + offset;
      if (serverNow < payload.showEndsAtMs) {
        useGameStore.getState().setPhase('show', payload.showEndsAtMs);
      } else {
        useGameStore.getState().snapshotGhosts();
        useGameStore.getState().setPhase('hide', payload.hideEndsAtMs);
      }
    },
    [currentUser.id]
  );

  const refreshMembers = useCallback(async () => {
    const res = await fetch('/api/room/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId: room.id, action: 'sync' }),
    });
    const data = await res.json().catch(() => null);
    if (data?.closed) {
      router.replace('/lobby');
      return [];
    }
    if (data?.room) {
      setRoom(data.room as Room);
    }
    if (Array.isArray(data?.members)) {
      setMembers(data.members as RoomMember[]);
      membersRef.current = data.members as RoomMember[];
      return data.members as RoomMember[];
    }
    return membersRef.current;
  }, [room.id, router]);

  // Realtime Presence + Broadcast for room:{id} (stable channel, never tears down on member state changes)
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(`room:${room.id}`, {
      config: {
        presence: { key: currentUser.id },
        broadcast: { self: false, ack: false },
      },
    });
    channelRef.current = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setOnlineIds(new Set(Object.keys(state)));
      })
      .on('broadcast', { event: 'members_updated' }, ({ payload }) => {
        if (payload?.kickedUserId === currentUser.id) {
          router.replace('/lobby');
          return;
        }
        if (Array.isArray(payload?.members)) {
          setMembers(payload.members as RoomMember[]);
        }
      })
      .on('broadcast', { event: 'room_updated' }, ({ payload }) => {
        if (payload?.room) {
          setRoom(payload.room as Room);
        }
      })
      .on('broadcast', { event: 'room_closed' }, () => {
        router.replace('/lobby');
      })
      .on('broadcast', { event: 'match_started' }, async ({ payload }) => {
        const latestMembers = await refreshMembers();
        setRoom((prev) => ({ ...prev, status: 'playing' }));
        applyRoundStart(payload as NextRoundPayload, payload.serverNowMs, latestMembers);
      })
      .on('broadcast', { event: 'show_move' }, ({ payload }) => {
        const state = useGameStore.getState();
        // Strict anti-cheat & visibility rule: ONLY apply real-time rival movements during VISIBLE ('show')!
        // As soon as VISIBLE ends ('hide'), rivals freeze into their last-seen ghost and become invisible.
        if (state.phase !== 'show') return;
        const uid = payload?.userId as string | undefined;
        if (!uid || uid === currentUser.id) return;
        if (
          typeof payload?.roundNumber === 'number' &&
          payload.roundNumber !== state.roundNumber
        ) {
          return;
        }
        const nx = Number(payload?.x);
        const nz = Number(payload?.z);
        const na = Number(payload?.angle);
        if (!Number.isFinite(nx) || !Number.isFinite(nz) || !Number.isFinite(na)) {
          return;
        }
        state.updateRemotePose(uid, nx, nz, na);
      })
      .on('broadcast', { event: 'player_locked' }, ({ payload }) => {
        const lockedUid = payload?.userId as string | undefined;
        if (!lockedUid) return;
        const curr = useGameStore.getState().players;
        if (curr[lockedUid]) {
          useGameStore.setState({
            players: {
              ...curr,
              [lockedUid]: { ...curr[lockedUid], locked: true },
            },
          });
        }
      })
      .on('broadcast', { event: 'player_fell' }, ({ payload }) => {
        const fellUid = payload?.userId as string | undefined;
        if (!fellUid) return;
        useGameStore
          .getState()
          .eliminateByFall(
            fellUid,
            typeof payload?.x === 'number' ? payload.x : undefined,
            typeof payload?.z === 'number' ? payload.z : undefined
          );
      })
      .on('broadcast', { event: 'match_ended' }, ({ payload }) => {
        pendingNextRoundRef.current = null;
        if (payload?.rankedResults?.[currentUser.id]) {
          setMyRankedOutcome(payload.rankedResults[currentUser.id] as RankedOutcomeSummary);
        }
        if (payload?.coinRewards?.[currentUser.id]) {
          setMyCoinReward(payload.coinRewards[currentUser.id] as MatchCoinAwardSummary);
        }
        // Let the falling player watch their character plunge down the abyss before showing the modal
        setTimeout(() => {
          useGameStore
            .getState()
            .setMatchEnded(payload?.winnerId ?? null, Boolean(payload?.isTie));
        }, 2900);
        setTimeout(() => {
          router.replace('/lobby');
        }, 9000);
      })
      .on('broadcast', { event: 'reveal' }, ({ payload }) => {
        const offset = (payload.serverNowMs as number) - Date.now();
        useGameStore.getState().setClockOffsetMs(offset);
        if (Array.isArray(payload.powerUps)) {
          useGameStore.getState().setPowerUps(payload.powerUps as ArenaPowerUp[]);
        }
        useGameStore
          .getState()
          .applyResolution(payload.resolution as RoundResolution, payload.locks);
        useGameStore.getState().setPhase('reveal', payload.revealEndsAtMs as number);

        if (payload.matchEnded) {
          pendingNextRoundRef.current = null;
          if (payload?.rankedResults?.[currentUser.id]) {
            setMyRankedOutcome(payload.rankedResults[currentUser.id] as RankedOutcomeSummary);
          }
          if (payload?.coinRewards?.[currentUser.id]) {
            setMyCoinReward(payload.coinRewards[currentUser.id] as MatchCoinAwardSummary);
          }
          setTimeout(() => {
            useGameStore
              .getState()
              .setMatchEnded(payload.winnerId ?? null, Boolean(payload.isTie));
          }, 3200);
          setTimeout(() => {
            router.replace('/lobby');
          }, 9500);
        } else if (payload.nextRound) {
          pendingNextRoundRef.current = payload.nextRound as NextRoundPayload;
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            userId: currentUser.id,
            username: currentUser.username,
          });
          // In Ranked rooms, automatically confirm Ready as soon as this device connects!
          if (room.is_ranked && room.status === 'lobby' && !rankedAutoReadySentRef.current) {
            rankedAutoReadySentRef.current = true;
            await fetch('/api/room/action', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                roomId: room.id,
                action: 'toggle_ready',
                isReady: true,
              }),
            }).catch(() => {});
          }
          // Sync latest member list right on join so existing players & newcomers are in sync
          refreshMembers();
        }
      });

    // Attempt reconnect if room is already playing
    if (room.status === 'playing') {
      invokeAuthoritative('handle_disconnect', '/api/match/reconnect', {
        roomId: room.id,
        action: 'reconnect',
      })
        .then((data) => {
          if (data?.latestRound && !data.latestRound.resolved_at) {
            const fs = data.latestRound.floor_state;
            applyRoundStart(
              {
                roundId: data.latestRound.id,
                roundNumber: data.latestRound.round_number,
                seed: data.latestRound.seed,
                activeRadius: fs.activeRadius,
                spawns: fs.spawns,
                playerBuffs: fs.playerBuffs,
                showEndsAtMs: fs.showEndsAtMs,
                hideEndsAtMs: fs.hideEndsAtMs,
              },
              data.serverNowMs,
              membersRef.current
            );
          }
        })
        .catch(() => {});
    }

    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [applyRoundStart, currentUser.id, currentUser.username, refreshMembers, room.id, room.status, router]);

  // Lightweight fallback sync every 2.5s + live Lobby presence so you can invite online players in-app!
  useEffect(() => {
    if (room.status !== 'lobby') return;
    const poll = setInterval(() => {
      refreshMembers();
    }, 2500);

    const supabase = createClient();
    const lobbyPresence = supabase.channel('global-lobby-presence');
    lobbyPresence
      .on('presence', { event: 'sync' }, () => {
        const state = lobbyPresence.presenceState<{
          userId: string;
          username: string;
          avatar: string | null;
        }>();
        const list: Array<{ userId: string; username: string; avatar: string | null }> = [];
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
        setLobbyOnlineUsers(list);
      })
      .subscribe();

    return () => {
      clearInterval(poll);
      supabase.removeChannel(lobbyPresence);
    };
  }, [currentUser.id, refreshMembers, room.status]);

  async function handleInviteInApp(targetUserId: string) {
    setInvitedIds((prev) => new Set(prev).add(targetUserId));
    await fetch('/api/room/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: room.id,
        action: 'invite',
        targetUserId,
        fromUsername: currentUser.username ?? 'Piloto',
      }),
    }).catch(() => {});
  }

  // Broadcast local player movement & aim in real time ONLY during VISIBLE ('show') phase!
  // Stops immediately once VISIBLE ends so OCULTO ('hide') remains 100% invisible & secret.
  useEffect(() => {
    if (room.status !== 'playing') return;

    const syncInterval = setInterval(() => {
      const ch = channelRef.current;
      if (!ch) return;

      const state = useGameStore.getState();
      if (state.phase !== 'show') return;

      const serverNow = Date.now() + state.clockOffsetMs;
      if (serverNow >= showEndsAtRef.current) return;

      const me = state.players[state.localPlayerId];
      if (!me || !me.alive) return;

      const prev = lastBroadcastPoseRef.current;
      const moved = Math.hypot(me.x - prev.x, me.z - prev.z);
      const turned = Math.abs(me.angle - prev.angle);
      if (
        prev.roundNumber === state.roundNumber &&
        moved < 0.01 &&
        turned < 0.015
      ) {
        return;
      }

      lastBroadcastPoseRef.current = {
        roundNumber: state.roundNumber,
        x: me.x,
        z: me.z,
        angle: me.angle,
      };

      ch.send({
        type: 'broadcast',
        event: 'show_move',
        payload: {
          roundNumber: state.roundNumber,
          userId: currentUser.id,
          x: Number(me.x.toFixed(3)),
          z: Number(me.z.toFixed(3)),
          angle: Number(me.angle.toFixed(3)),
        },
      }).catch(() => {});
    }, 55);

    return () => clearInterval(syncInterval);
  }, [currentUser.id, room.status]);

  // Client-side phase timer synced to server clock offset
  useEffect(() => {
    if (room.status !== 'playing') return;

    const interval = setInterval(async () => {
      const state = useGameStore.getState();
      const serverNow = Date.now() + state.clockOffsetMs;

      if (state.phase === 'show' && serverNow >= showEndsAtRef.current) {
        state.snapshotGhosts();
        state.setPhase('hide', hideEndsAtRef.current);
        return;
      }

      if (
        state.phase === 'hide' &&
        serverNow >= hideEndsAtRef.current &&
        currentRoundIdRef.current &&
        resolveRequestedRef.current !== currentRoundIdRef.current
      ) {
        resolveRequestedRef.current = currentRoundIdRef.current;
        const me = state.players[state.localPlayerId];
        if (me && me.alive && !me.locked) {
          state.lockLocalShot();
          await invokeAuthoritative('lock_shot', '/api/match/lock', {
            roundId: currentRoundIdRef.current,
            x: me.x,
            z: me.z,
            angle: me.angle,
          }).catch(() => {});
        }
        await invokeAuthoritative('resolve_round', '/api/match/resolve', {
          roundId: currentRoundIdRef.current,
        });
        return;
      }

      if (
        state.phase === 'reveal' &&
        serverNow >= state.phaseEndsAtMs &&
        pendingNextRoundRef.current
      ) {
        const next = pendingNextRoundRef.current;
        pendingNextRoundRef.current = null;
        applyRoundStart(next, serverNow, members);
      }
    }, 100);

    return () => clearInterval(interval);
  }, [applyRoundStart, members, room.status]);

  const handleFireShot = useCallback(async () => {
    const state = useGameStore.getState();
    const me = state.players[state.localPlayerId];
    if (!me || !me.alive || me.locked || state.phase !== 'hide' || !currentRoundIdRef.current) {
      return;
    }

    state.lockLocalShot();
    const data = await invokeAuthoritative('lock_shot', '/api/match/lock', {
      roundId: currentRoundIdRef.current,
      x: me.x,
      z: me.z,
      angle: me.angle,
    });

    if (data?.allLocked && resolveRequestedRef.current !== currentRoundIdRef.current) {
      resolveRequestedRef.current = currentRoundIdRef.current;
      await invokeAuthoritative('resolve_round', '/api/match/resolve', {
        roundId: currentRoundIdRef.current,
      });
    }
  }, []);

  async function handleToggleReady() {
    if (!myMember || togglingReady) return;
    const nextReady = !myMember.is_ready;
    setTogglingReady(true);
    // Optimistic UI update so click feels instant
    setMembers((prev) =>
      prev.map((m) => (m.user_id === currentUser.id ? { ...m, is_ready: nextReady } : m))
    );
    try {
      const res = await fetch('/api/room/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: room.id,
          action: 'toggle_ready',
          isReady: nextReady,
        }),
      });
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.members)) {
        setMembers(data.members as RoomMember[]);
      }
    } finally {
      setTogglingReady(false);
    }
  }

  async function handleKick(targetUserId: string) {
    if (!isHost || targetUserId === currentUser.id) return;
    const res = await fetch('/api/room/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: room.id,
        action: 'kick',
        targetUserId,
      }),
    });
    const data = await res.json().catch(() => null);
    if (Array.isArray(data?.members)) {
      setMembers(data.members as RoomMember[]);
    }
  }

  async function handleUpdateHideSeconds(hideSeconds: number) {
    if (!isHost || room.is_ranked) return;
    setRoom((prev) => ({
      ...prev,
      settings: { ...prev.settings, hideSeconds },
    }));
    await fetch('/api/room/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: room.id,
        action: 'settings',
        hideSeconds,
      }),
    });
  }

  async function handleUpdateMaxPlayers(maxPlayers: number) {
    if (!isHost || room.is_ranked) return;
    const clamped = Math.max(Math.max(2, members.length), Math.min(8, maxPlayers));
    setRoom((prev) => ({ ...prev, max_players: clamped }));
    await fetch('/api/room/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: room.id,
        action: 'settings',
        maxPlayers: clamped,
      }),
    });
  }

  async function handleLeaveRoom() {
    await fetch('/api/room/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: room.id,
        action: 'leave',
      }),
    }).catch(() => {});
    router.replace('/lobby');
  }

  const handleStartMatch = useCallback(async () => {
    setStarting(true);
    setError(null);
    try {
      const data = await invokeAuthoritative('start_match', '/api/match/start', {
        roomId: room.id,
      });
      if (data?.error) {
        setError(data.error);
        autoStartTriggeredRef.current = false;
      }
    } catch {
      setError('No se pudo iniciar la partida. Intentá de nuevo.');
      autoStartTriggeredRef.current = false;
    } finally {
      setStarting(false);
    }
  }, [room.id]);

  // Auto-start as soon as ALL players in the room (>= 2) have marked Ready!
  // In Ranked rooms, any connected player can trigger the atomic start guard once all devices connected.
  useEffect(() => {
    if (
      room.status === 'lobby' &&
      allReady &&
      (isHost || room.is_ranked) &&
      !starting &&
      !autoStartTriggeredRef.current
    ) {
      autoStartTriggeredRef.current = true;
      handleStartMatch();
    }
    if (!allReady) {
      autoStartTriggeredRef.current = false;
    }
  }, [allReady, handleStartMatch, isHost, room.is_ranked, room.status, starting]);

  const handleLocalFall = useCallback(async () => {
    const state = useGameStore.getState();
    const me = state.players[state.localPlayerId];
    await fetch('/api/match/fall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId: room.id, x: me?.x, z: me?.z }),
    }).catch(() => {});
  }, [room.id]);

  // LIVE ONLINE ARENA VIEW (stays active during REVEAL and game_end even after room is deleted/finished)
  if (room.status === 'playing' || phase !== 'waiting') {
    return (
      <div className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-[#060a16]">
        <ArenaCanvas onFireShot={handleFireShot} onPlayerFall={handleLocalFall} />
        <GameHUD />
        <TouchControls onFireShot={handleFireShot} />
        <RotateDeviceOverlay />

        {phase === 'game_end' && (
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-cyan-400/40 bg-[#0c1224] p-6 text-center shadow-2xl space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-400/15 text-cyan-300 border border-cyan-400/30">
                <Trophy className="h-7 w-7" />
              </div>
              <div>
                <h2 className="text-2xl font-black text-white">
                  {isTie
                    ? '¡EMPATE TOTAL!'
                    : winnerId === currentUser.id
                      ? '¡GANASTE LA PARTIDA!'
                      : `Ganó ${arenaPlayers[winnerId ?? '']?.username ?? 'Rival'}`}
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  La sala se cerró automáticamente. Volviendo al Lobby...
                </p>
              </div>

              {myCoinReward && (
                <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs font-bold text-amber-200 flex items-center justify-between gap-2">
                  <span>🪙 Monedas ganadas:</span>
                  <span className="font-mono text-sm font-black text-amber-300">
                    +{myCoinReward.totalCoins} (Saldo: {myCoinReward.newBalance})
                  </span>
                </div>
              )}

              {myRankedOutcome && (
                <div className="rounded-xl border border-rose-400/35 bg-[#070b18] p-3.5 text-left space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <RankBadge
                      tier={myRankedOutcome.tierAfter}
                      division={myRankedOutcome.divisionAfter}
                      lp={
                        myRankedOutcome.tierAfter !== 'unranked'
                          ? myRankedOutcome.lpAfter
                          : undefined
                      }
                      size="sm"
                    />
                    {myRankedOutcome.tierAfter === 'unranked' ? (
                      <span className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-xs font-black text-amber-200">
                        Ubicación {10 - myRankedOutcome.placementGamesLeftAfter}/10
                      </span>
                    ) : (
                      <span
                        className={`rounded-lg px-2.5 py-1 font-mono text-sm font-black ${
                          myRankedOutcome.lpDelta >= 0
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {myRankedOutcome.lpDelta >= 0
                          ? `+${myRankedOutcome.lpDelta} LP`
                          : `${myRankedOutcome.lpDelta} LP`}
                      </span>
                    )}
                  </div>
                  {myRankedOutcome.promotedTier && (
                    <p className="text-center text-xs font-black uppercase tracking-wider text-amber-300">
                      ★ ¡Ascendiste de Rango! ★
                    </p>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => router.replace('/lobby')}
                className="flex w-full items-center justify-center rounded-xl bg-gradient-to-r from-blue-600 to-cyan-400 px-4 py-2.5 text-sm font-black text-slate-950 cursor-pointer"
              >
                Volver al Lobby ahora
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // WAITING ROOM LOBBY VIEW
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:py-8 safe-x safe-bottom space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleLeaveRoom}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Salir de la sala
        </button>

        <ShareInviteButton code={room.code} roomName={room.name} />
      </div>

      <section className="rounded-2xl border border-blue-500/25 bg-[#0c1224]/90 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="inline-block rounded-md bg-blue-600/25 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-cyan-300">
              {room.is_ranked ? 'RANKED' : room.is_public ? 'SALA PÚBLICA' : 'SALA PRIVADA'}
            </span>
            <h1 className="mt-1 text-2xl font-black text-white">{room.name}</h1>
            <p className="text-xs text-slate-400">
              {members.length} / {room.max_players} jugadores · Listos:{' '}
              <strong className={allReady ? 'text-emerald-300' : 'text-amber-300'}>
                {readyCount}/{members.length}
              </strong>{' '}
              · Oculto {room.settings?.hideSeconds ?? 7}s
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {!room.is_ranked && (
              <button
                type="button"
                onClick={handleToggleReady}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-black transition-colors cursor-pointer ${
                  myMember?.is_ready
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                    : 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200 hover:bg-cyan-400/25'
                }`}
              >
                <Check className="h-4 w-4" />
                {myMember?.is_ready ? 'Listo ✓' : 'Marcar Listo'}
              </button>
            )}

            {(isHost || room.is_ranked) && (
              <button
                type="button"
                onClick={handleStartMatch}
                disabled={
                  starting ||
                  members.length < minPlayersToStart ||
                  (!room.is_ranked &&
                    !members.every((m) => m.is_ready || m.user_id === room.host_id))
                }
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-400 px-5 py-2.5 text-xs font-black text-slate-950 shadow-[0_0_20px_rgba(0,229,255,0.35)] hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {starting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4 fill-current" />
                )}
                {members.length < minPlayersToStart
                  ? `ESPERANDO JUGADORES (MÍN. ${minPlayersToStart})`
                  : allReady
                    ? 'INICIANDO...'
                    : 'INICIAR PARTIDA'}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            {error}
          </div>
        )}

        {/* Players List with Realtime Presence */}
        <div className="grid gap-2.5 sm:grid-cols-2">
          {members.map((m) => {
            const online = onlineIds.has(m.user_id);
            const memberIsHost = m.user_id === room.host_id;
            return (
              <div
                key={m.user_id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#070b18] px-3.5 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarBadge
                    avatar={m.profile?.avatar}
                    username={m.profile?.username}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-white">
                        {m.profile?.username ?? 'Piloto'}
                      </span>
                      {memberIsHost && (
                        <Crown className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Wifi
                        className={`h-3 w-3 ${online ? 'text-emerald-400' : 'text-slate-600'}`}
                      />
                      <span>{online ? 'Conectado' : 'Sin señal'}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-black uppercase ${
                      m.is_ready
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {m.is_ready ? 'Listo' : 'Esperando'}
                  </span>
                  {isHost && !memberIsHost && !room.is_ranked && (
                    <button
                      type="button"
                      onClick={() => handleKick(m.user_id)}
                      title="Expulsar jugador"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                    >
                      <UserMinus className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* In-App Live Lobby Invite Panel (Zero WhatsApp required!) */}
        {!room.is_ranked && (
          <div className="rounded-xl border border-cyan-400/25 bg-[#070b18] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-black uppercase tracking-wider text-cyan-300">
                Invitar jugadores conectados en el Lobby
              </p>
              <span className="text-[11px] text-slate-400">
                {room.is_public
                  ? 'Tu sala ya aparece abierta en el Lobby para todos'
                  : 'Sala privada (solo invitación o código)'}
              </span>
            </div>

            {lobbyOnlineUsers.filter((u) => !members.some((m) => m.user_id === u.userId))
              .length === 0 ? (
              <p className="text-xs text-slate-400">
                Cualquier jugador que esté en el Lobby puede entrar directo haciendo clic en{' '}
                <strong className="text-cyan-300">{room.name}</strong> en &ldquo;Salas Abiertas en Vivo&rdquo;.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {lobbyOnlineUsers
                  .filter((u) => !members.some((m) => m.user_id === u.userId))
                  .map((u) => {
                    const sent = invitedIds.has(u.userId);
                    return (
                      <button
                        key={u.userId}
                        type="button"
                        onClick={() => handleInviteInApp(u.userId)}
                        disabled={sent}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                          sent
                            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-cyan-400/40 bg-cyan-400/15 text-cyan-200 hover:bg-cyan-400/25'
                        }`}
                      >
                        <Send className="h-3 w-3" />
                        {sent ? `Invitado ${u.username} ✓` : `Invitar a ${u.username}`}
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* Host Settings */}
        {isHost && !room.is_ranked && (
          <div className="rounded-xl border border-white/10 bg-[#070b18] p-4 grid gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                <Settings2 className="h-4 w-4 text-cyan-300" />
                Cupo máx.: {room.max_players} jugadores
              </div>
              <input
                type="range"
                min={Math.max(2, members.length)}
                max={8}
                value={room.max_players}
                onChange={(e) => handleUpdateMaxPlayers(Number(e.target.value))}
                className="w-28 accent-cyan-400"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-300">
                Tiempo Oculto: {room.settings?.hideSeconds ?? 7}s
              </span>
              <input
                type="range"
                min={5}
                max={20}
                value={room.settings?.hideSeconds ?? 7}
                onChange={(e) => handleUpdateHideSeconds(Number(e.target.value))}
                className="w-28 accent-cyan-400"
              />
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
