'use client';

import { useEffect, useState } from 'react';
import { Check, Coins, Crown, Loader2, ShoppingBag, Sparkles, User } from 'lucide-react';
import {
  COIN_REWARDS,
  SHOP_CATALOG,
  SHOP_ITEM_MAP,
  type PlayerWallet,
  type ShopCategory,
  type ShopItem,
} from '@/game/shop/shopCatalog';
import { useSettingsStore } from '@/game/store/useSettingsStore';
import { ShopPreviewCanvas } from '@/components/shop/ShopPreviewCanvas';

interface ShopClientProps {
  initialWallet: PlayerWallet;
}

const TABS: Array<{ id: ShopCategory; label: string; subtitle: string }> = [
  {
    id: 'real',
    label: 'Skins Reales',
    subtitle: 'Leyendas humanas y trajes especiales',
  },
  {
    id: 'robot',
    label: 'Skins de Robot',
    subtitle: 'Armaduras metálicas y reactores neón',
  },
  {
    id: 'hat',
    label: 'Sombreros',
    subtitle: 'Accesorios 3D compatibles con cualquier skin',
  },
];

export function ShopClient({ initialWallet }: ShopClientProps) {
  const [wallet, setWallet] = useState<PlayerWallet>(initialWallet);
  const [activeTab, setActiveTab] = useState<ShopCategory>('real');
  const [previewSkin, setPreviewSkin] = useState<string>(initialWallet.equippedSkin);
  const [previewHat, setPreviewHat] = useState<string>(initialWallet.equippedHat);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const setEquippedCosmetics = useSettingsStore((s) => s.setEquippedCosmetics);

  useEffect(() => {
    setEquippedCosmetics(wallet.equippedSkin, wallet.equippedHat);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('octagon-wallet-updated', { detail: wallet })
      );
    }
  }, [setEquippedCosmetics, wallet]);

  function handleSelectPreview(item: ShopItem) {
    if (item.category === 'hat') {
      setPreviewHat(item.id);
    } else {
      setPreviewSkin(item.id);
    }
  }

  async function handleAction(action: 'buy' | 'equip', item: ShopItem) {
    if (busyItemId) return;
    setBusyItemId(item.id);
    setFeedback(null);
    handleSelectPreview(item);

    try {
      const res = await fetch('/api/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, itemId: item.id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.error) {
        setFeedback({
          type: 'err',
          text: data?.error ?? 'No se pudo completar la operación.',
        });
        return;
      }

      if (data?.wallet) {
        const nextWallet = data.wallet as PlayerWallet;
        setWallet(nextWallet);
        setPreviewSkin(nextWallet.equippedSkin);
        setPreviewHat(nextWallet.equippedHat);
        setFeedback({
          type: 'ok',
          text:
            action === 'buy'
              ? `¡Compraste y equipaste ${item.name}!`
              : `¡Equipaste ${item.name}!`,
        });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Error de red con la tienda.' });
    } finally {
      setBusyItemId(null);
    }
  }

  const visibleItems = SHOP_CATALOG.filter((item) => item.category === activeTab);
  const previewSkinMeta = SHOP_ITEM_MAP[previewSkin];
  const previewHatMeta = SHOP_ITEM_MAP[previewHat];
  const accentColor = previewSkinMeta?.previewAccent ?? '#00e5ff';

  return (
    <div className="space-y-6">
      {/* Top Banner: Coin Balance & Earning Formula */}
      <section className="rounded-2xl border border-amber-400/35 bg-gradient-to-r from-[#171226] via-[#0d1428] to-[#0c1224] p-5 shadow-[0_0_35px_rgba(250,204,21,0.12)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
            <ShoppingBag className="h-3 w-3" />
            TIENDA OFICIAL · SKINS Y SOMBREROS 3D
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            Personalizá tu Campeón
          </h1>
          <p className="text-xs text-slate-300">
            Ganá monedas jugando:{' '}
            <strong className="text-amber-300">+{COIN_REWARDS.PER_KILL} monedas</strong> por
            cada Kill ·{' '}
            <strong className="text-emerald-300">+{COIN_REWARDS.PER_WIN} monedas</strong> por
            Victoria ·{' '}
            <strong className="text-cyan-300">
              +{COIN_REWARDS.PER_TIE} y +{COIN_REWARDS.PER_TIE} monedas
            </strong>{' '}
            por Empate.
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-amber-400/45 bg-[#070b18]/90 px-5 py-3.5 shrink-0 shadow-[0_0_24px_rgba(250,204,21,0.18)]">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300 border border-amber-400/40">
            <Coins className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Tu Saldo
            </span>
            <span className="font-mono text-2xl font-black text-amber-300">
              {wallet.coins}
            </span>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-bold ${
            feedback.type === 'ok'
              ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
              : 'border-rose-400/45 bg-rose-500/15 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Main Split Grid: Left 3D Turntable Preview | Right Catalog */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Left Sticky 3D Preview Card */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-3 rounded-2xl border border-blue-500/25 bg-[#0c1224]/90 p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                Vista Previa 3D en Vivo
              </p>
              <h2 className="text-base font-black text-white">
                {previewSkinMeta?.name ?? 'Skin'}
              </h2>
            </div>
            {(previewSkin !== wallet.equippedSkin ||
              previewHat !== wallet.equippedHat) && (
              <button
                type="button"
                onClick={() => {
                  setPreviewSkin(wallet.equippedSkin);
                  setPreviewHat(wallet.equippedHat);
                }}
                className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                Ver equipado
              </button>
            )}
          </div>

          <ShopPreviewCanvas
            skinId={previewSkin}
            hatId={previewHat}
            accentColor={accentColor}
          />

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-white/10 bg-[#070b18] p-2.5">
              <span className="block text-[10px] font-semibold uppercase text-slate-400">
                Skin en vista
              </span>
              <span className="font-bold text-white">
                {previewSkinMeta?.name ?? 'Mecha Sombra'}
              </span>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#070b18] p-2.5">
              <span className="block text-[10px] font-semibold uppercase text-slate-400">
                Sombrero en vista
              </span>
              <span className="font-bold text-white">
                {previewHatMeta?.name ?? 'Sin Sombrero'}
              </span>
            </div>
          </div>
        </div>

        {/* Right Category Tabs + Item Cards */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex flex-col items-center justify-center rounded-xl border px-3 py-2.5 text-center transition-all cursor-pointer ${
                    active
                      ? 'border-cyan-400 bg-cyan-400/15 text-white shadow-[0_0_18px_rgba(0,229,255,0.22)]'
                      : 'border-white/10 bg-[#0c1224]/80 text-slate-400 hover:border-white/25 hover:text-slate-200'
                  }`}
                >
                  <span className="text-xs sm:text-sm font-black">{tab.label}</span>
                  <span className="hidden sm:block text-[10px] text-slate-400 mt-0.5">
                    {tab.subtitle}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {visibleItems.map((item) => {
              const isHat = item.category === 'hat';
              const owned = isHat
                ? wallet.ownedHats.includes(item.id)
                : wallet.ownedSkins.includes(item.id);
              const equipped = isHat
                ? wallet.equippedHat === item.id
                : wallet.equippedSkin === item.id;
              const isPreviewed = isHat
                ? previewHat === item.id
                : previewSkin === item.id;
              const canAfford = wallet.coins >= item.price;
              const busy = busyItemId === item.id;

              return (
                <div
                  key={item.id}
                  onClick={() => handleSelectPreview(item)}
                  className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-all cursor-pointer ${
                    isPreviewed
                      ? 'border-cyan-400/70 bg-[#101a35] shadow-[0_0_24px_rgba(0,229,255,0.14)]'
                      : 'border-white/10 bg-[#0c1224]/85 hover:border-cyan-400/35'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider"
                        style={{
                          backgroundColor: `${item.previewAccent}22`,
                          color: item.previewAccent,
                          border: `1px solid ${item.previewAccent}55`,
                        }}
                      >
                        {item.category === 'real' ? (
                          <User className="h-3 w-3" />
                        ) : item.category === 'hat' ? (
                          <Crown className="h-3 w-3" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        {item.badge ??
                          (item.category === 'real'
                            ? 'REAL'
                            : item.category === 'hat'
                              ? 'SOMBRERO'
                              : 'ROBOT')}
                      </span>

                      {owned ? (
                        <span className="text-[11px] font-bold text-emerald-300">
                          {equipped ? 'Equipado ✓' : 'Adquirido'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-black text-amber-300">
                          🪙 {item.price}
                        </span>
                      )}
                    </div>

                    <div>
                      <h3 className="text-base font-black text-white">{item.name}</h3>
                      <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <div className="pt-1">
                    {equipped ? (
                      <button
                        type="button"
                        disabled
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/20 px-3 py-2 text-xs font-black text-emerald-200"
                      >
                        <Check className="h-4 w-4" />
                        EQUIPADO
                      </button>
                    ) : owned ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAction('equip', item);
                        }}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-400/20 px-3 py-2 text-xs font-black text-cyan-100 hover:bg-cyan-400/30 cursor-pointer"
                      >
                        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        EQUIPAR
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || !canAfford}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAction('buy', item);
                        }}
                        className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black transition-all ${
                          canAfford
                            ? 'bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.3)] hover:brightness-110 cursor-pointer'
                            : 'border border-white/10 bg-slate-900 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {canAfford
                          ? `COMPRAR · 🪙 ${item.price}`
                          : `FALTAN 🪙 ${item.price - wallet.coins}`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
