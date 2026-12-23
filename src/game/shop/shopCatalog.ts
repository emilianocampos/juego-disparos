export type ShopCategory = 'real' | 'robot' | 'hat';

export interface ShopItem {
  id: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  badge?: string;
  previewAccent: string;
}

export const COIN_REWARDS = {
  PER_KILL: 3,
  PER_WIN: 10,
  PER_TIE: 5,
} as const;

export function calculateMatchCoinReward(params: {
  kills: number;
  wonMatch: boolean;
  tiedForFirst: boolean;
}): {
  killCoins: number;
  outcomeCoins: number;
  totalCoins: number;
} {
  const safeKills = Math.max(0, Math.floor(params.kills));
  const killCoins = safeKills * COIN_REWARDS.PER_KILL;
  const outcomeCoins = params.wonMatch
    ? COIN_REWARDS.PER_WIN
    : params.tiedForFirst
      ? COIN_REWARDS.PER_TIE
      : 0;
  return {
    killCoins,
    outcomeCoins,
    totalCoins: killCoins + outcomeCoins,
  };
}

export const DEFAULT_SKIN_ID = 'robot_default';
export const DEFAULT_HAT_ID = 'hat_none';

export const SHOP_CATALOG: ShopItem[] = [
  // ================= SKINS REALES =================
  {
    id: 'real_messi_10',
    category: 'real',
    name: 'El 10 Campeón',
    description:
      'Camiseta albiceleste con el 10 y MESSI en la espalda, parche dorado, mangas térmicas negras, short negro y botines dorados.',
    price: 80,
    badge: 'LEYENDA ★',
    previewAccent: '#38bdf8',
  },
  {
    id: 'real_pedime_ya',
    category: 'real',
    name: 'Repartidor Pedime Ya',
    description:
      'Campera oficial fucsia-roja, casco de moto, franjas reflectivas y mochila térmica cuadrada en la espalda que dice PEDIME YA.',
    price: 70,
    badge: 'DELIVERY 🛵',
    previewAccent: '#ff174f',
  },
  {
    id: 'real_santa',
    category: 'real',
    name: 'Papá Noel',
    description:
      'Traje navideño rojo con bordes de piel blanca, cinturón con hebilla dorada, gran barba blanca 3D y gorro con pompón.',
    price: 65,
    badge: 'NAVIDAD 🎄',
    previewAccent: '#ef4444',
  },
  {
    id: 'real_agent',
    category: 'real',
    name: 'Agente Ejecutivo',
    description:
      'Personaje humano con traje negro de gala, camisa blanca, corbata carmesí y lentes oscuros.',
    price: 45,
    badge: 'ÉPICO',
    previewAccent: '#f43f5e',
  },
  {
    id: 'real_ninja',
    category: 'real',
    name: 'Maestro Shinobi',
    description:
      'Guerrero sigiloso con atuendo táctico nocturno, máscara, vendas y cinta roja.',
    price: 55,
    badge: 'ÉPICO',
    previewAccent: '#ef4444',
  },

  // ================= SKINS DE ROBOT =================
  {
    id: 'robot_default',
    category: 'robot',
    name: 'Mecha Sombra (Base)',
    description: 'Armadura táctica estándar de carbono oscuro del octágono.',
    price: 0,
    badge: 'BASE',
    previewAccent: '#00e5ff',
  },
  {
    id: 'robot_chrome',
    category: 'robot',
    name: 'Titán Cromo',
    description: 'Chasis de titanio plateado pulido con núcleo reactor cian.',
    price: 20,
    previewAccent: '#e2e8f0',
  },
  {
    id: 'robot_crimson',
    category: 'robot',
    name: 'Reactor Magma',
    description: 'Placas blindadas volcánicas rojo carmesí con circuitos incandescentes.',
    price: 30,
    previewAccent: '#ff4500',
  },
  {
    id: 'robot_emerald',
    category: 'robot',
    name: 'Cyborg Bio-Neón',
    description: 'Aleación oscura con conductos de plasma verde esmeralda.',
    price: 35,
    previewAccent: '#10b981',
  },
  {
    id: 'robot_gold',
    category: 'robot',
    name: 'Centurión Imperial',
    description: 'Armadura pesada bañada en oro metálico de alto brillo.',
    price: 60,
    badge: 'LÍDER',
    previewAccent: '#facc15',
  },

  // ================= SOMBREROS =================
  {
    id: 'hat_none',
    category: 'hat',
    name: 'Sin Sombrero',
    description: 'Cabeza descubierta sin accesorios adicionales.',
    price: 0,
    badge: 'BASE',
    previewAccent: '#64748b',
  },
  {
    id: 'hat_cap',
    category: 'hat',
    name: 'Gorra Urbana',
    description: 'Gorra deportiva azul y cian con visera frontal.',
    price: 12,
    previewAccent: '#0ea5e9',
  },
  {
    id: 'hat_cowboy',
    category: 'hat',
    name: 'Sombrero Vaquero',
    description: 'Clásico sombrero de ala ancha para duelistas rápidos.',
    price: 22,
    previewAccent: '#d97706',
  },
  {
    id: 'hat_tophat',
    category: 'hat',
    name: 'Galera de Gala',
    description: 'Sombrero de copa alta negro satinado con cinta dorada.',
    price: 28,
    previewAccent: '#eab308',
  },
  {
    id: 'hat_headphones',
    category: 'hat',
    name: 'Auriculares Gamer RGB',
    description: 'Headset envolvente con aros laterales luminosos.',
    price: 32,
    previewAccent: '#a855f7',
  },
  {
    id: 'hat_viking',
    category: 'hat',
    name: 'Casco Vikingo',
    description: 'Casco nórdico de hierro forjado con cuernos curvos.',
    price: 40,
    previewAccent: '#cbd5e1',
  },
  {
    id: 'hat_halo',
    category: 'hat',
    name: 'Aureola Celestial',
    description: 'Anillo de energía pura levitando sobre la cabeza.',
    price: 50,
    badge: 'BRILLANTE',
    previewAccent: '#38bdf8',
  },
  {
    id: 'hat_crown',
    category: 'hat',
    name: 'Corona del Campeón',
    description: 'Corona de oro macizo con puntas y gemas incrustadas.',
    price: 70,
    badge: 'REY ★',
    previewAccent: '#facc15',
  },
];

export const SHOP_ITEM_MAP: Record<string, ShopItem> = Object.fromEntries(
  SHOP_CATALOG.map((item) => [item.id, item])
);

export interface PlayerWallet {
  coins: number;
  ownedSkins: string[];
  ownedHats: string[];
  equippedSkin: string;
  equippedHat: string;
}

export function normalizeWallet(raw: Partial<PlayerWallet> | null | undefined): PlayerWallet {
  const ownedSkins = Array.from(
    new Set([DEFAULT_SKIN_ID, ...(Array.isArray(raw?.ownedSkins) ? raw.ownedSkins : [])])
  );
  const ownedHats = Array.from(
    new Set([DEFAULT_HAT_ID, ...(Array.isArray(raw?.ownedHats) ? raw.ownedHats : [])])
  );
  const equippedSkin =
    typeof raw?.equippedSkin === 'string' && ownedSkins.includes(raw.equippedSkin)
      ? raw.equippedSkin
      : DEFAULT_SKIN_ID;
  const equippedHat =
    typeof raw?.equippedHat === 'string' && ownedHats.includes(raw.equippedHat)
      ? raw.equippedHat
      : DEFAULT_HAT_ID;

  return {
    coins: Math.max(0, Math.floor(Number(raw?.coins ?? 0) || 0)),
    ownedSkins,
    ownedHats,
    equippedSkin,
    equippedHat,
  };
}
