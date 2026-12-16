export type RankTier =
  | 'unranked'
  | 'madera'
  | 'bronce'
  | 'plata'
  | 'oro'
  | 'platino'
  | 'diamante'
  | 'obsidiana'
  | 'diamante_rojo';

export interface Profile {
  id: string;
  username: string | null;
  avatar: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlayerStats {
  user_id: string;
  total_points: number;
  weekly_points: number;
  wins: number;
  kills: number;
  matches_played: number;
  current_streak: number;
  best_streak: number;
  updated_at: string;
}

export interface RankedProfile {
  user_id: string;
  season_id: string;
  mmr: number;
  tier: RankTier;
  division: number | null;
  lp: number;
  placement_games_left: number;
  peak_tier: RankTier | null;
  peak_division: number | null;
  peak_lp: number;
  demotion_shield_games: number;
  wins: number;
  losses: number;
  abandon_count: number;
  queue_ban_until: string | null;
  last_ranked_at: string | null;
  updated_at: string;
}

export interface RoomSettings {
  showSeconds: number;
  hideSeconds: number;
  hitboxRadius: number;
}

export interface Room {
  id: string;
  code: string;
  name: string;
  is_public: boolean;
  is_ranked: boolean;
  host_id: string | null;
  max_players: number;
  status: 'lobby' | 'playing' | 'finished';
  settings: RoomSettings;
  created_at: string;
  updated_at: string;
}

export interface RoomPlayer {
  room_id: string;
  user_id: string;
  is_ready: boolean;
  is_alive: boolean;
  score_in_match: number;
  joined_at: string;
  disconnected_at: string | null;
}
