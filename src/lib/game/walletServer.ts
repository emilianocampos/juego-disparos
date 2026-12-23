import { getAdminClient } from '@/lib/supabase/admin';
import {
  calculateMatchCoinReward,
  DEFAULT_HAT_ID,
  DEFAULT_SKIN_ID,
  normalizeWallet,
  type PlayerWallet,
} from '@/game/shop/shopCatalog';

function walletKey(userId: string): string {
  return `wallet:${userId}`;
}

/**
 * Loads a player's wallet from `public.ranked_config` (`key = 'wallet:<userId>'`).
 * If the player doesn't have a wallet row yet, initializes it automatically from any
 * historical kills/wins in `player_stats` (3 coins/kill + 10 coins/win).
 */
export async function getOrInitPlayerWallet(userId: string): Promise<PlayerWallet> {
  const admin = getAdminClient();
  const key = walletKey(userId);

  const { data: row } = await admin
    .from('ranked_config')
    .select('value')
    .eq('key', key)
    .maybeSingle();

  if (row?.value && typeof row.value === 'object') {
    return normalizeWallet(row.value as Partial<PlayerWallet>);
  }

  // First time creating wallet: seed coins from past matches if any exist
  const { data: stats } = await admin
    .from('player_stats')
    .select('kills, wins')
    .eq('user_id', userId)
    .maybeSingle();

  const seededCoins = Math.max(
    0,
    (stats?.kills ?? 0) * 3 + (stats?.wins ?? 0) * 10
  );

  const initial: PlayerWallet = {
    coins: seededCoins,
    ownedSkins: [DEFAULT_SKIN_ID],
    ownedHats: [DEFAULT_HAT_ID],
    equippedSkin: DEFAULT_SKIN_ID,
    equippedHat: DEFAULT_HAT_ID,
  };

  await admin.from('ranked_config').upsert({
    key,
    value: initial,
    updated_at: new Date().toISOString(),
  });

  return initial;
}

export async function savePlayerWallet(
  userId: string,
  wallet: PlayerWallet
): Promise<PlayerWallet> {
  const admin = getAdminClient();
  const clean = normalizeWallet(wallet);
  await admin.from('ranked_config').upsert({
    key: walletKey(userId),
    value: clean,
    updated_at: new Date().toISOString(),
  });
  return clean;
}

export async function getEquippedCosmeticsForUsers(
  userIds: string[]
): Promise<Record<string, { skinId: string; hatId: string }>> {
  const result: Record<string, { skinId: string; hatId: string }> = {};
  if (userIds.length === 0) return result;

  for (const uid of userIds) {
    result[uid] = { skinId: DEFAULT_SKIN_ID, hatId: DEFAULT_HAT_ID };
  }

  try {
    const admin = getAdminClient();
    const keys = userIds.map(walletKey);
    const { data: rows } = await admin
      .from('ranked_config')
      .select('key, value')
      .in('key', keys);

    for (const r of rows ?? []) {
      const uid = String(r.key).replace(/^wallet:/, '');
      const w = normalizeWallet(r.value as Partial<PlayerWallet>);
      result[uid] = {
        skinId: w.equippedSkin,
        hatId: w.equippedHat,
      };
    }
  } catch {
    // Fallback to defaults if offline / schema unavailable
  }

  return result;
}

export interface MatchCoinAwardSummary {
  killCoins: number;
  outcomeCoins: number;
  totalCoins: number;
  newBalance: number;
}

export async function awardMatchCoinsForParticipants(
  awards: Array<{
    userId: string;
    kills: number;
    wonMatch: boolean;
    tiedForFirst: boolean;
  }>
): Promise<Record<string, MatchCoinAwardSummary>> {
  const summaries: Record<string, MatchCoinAwardSummary> = {};

  await Promise.all(
    awards.map(async (entry) => {
      const reward = calculateMatchCoinReward({
        kills: entry.kills,
        wonMatch: entry.wonMatch,
        tiedForFirst: entry.tiedForFirst,
      });
      const current = await getOrInitPlayerWallet(entry.userId);
      const nextCoins = current.coins + reward.totalCoins;
      if (reward.totalCoins > 0) {
        await savePlayerWallet(entry.userId, {
          ...current,
          coins: nextCoins,
        });
      }
      summaries[entry.userId] = {
        ...reward,
        newBalance: nextCoins,
      };
    })
  );

  return summaries;
}
