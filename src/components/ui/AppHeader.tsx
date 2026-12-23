'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Shield, ShoppingBag, Trophy, User, Swords, Crosshair } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { AvatarBadge } from '@/components/ui/AvatarBadge';
import { useSettingsStore } from '@/game/store/useSettingsStore';
import { t } from '@/lib/i18n';
import type { Profile } from '@/lib/supabase/types';

interface AppHeaderProps {
  profile: Profile;
}

export function AppHeader({ profile }: AppHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [coins, setCoins] = useState<number | null>(null);
  const setEquippedCosmetics = useSettingsStore((s) => s.setEquippedCosmetics);

  const isLiveArena =
    pathname.startsWith('/practice') || pathname.startsWith('/room');

  useEffect(() => {
    if (isLiveArena) return;
    let active = true;
    fetch('/api/shop')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.wallet) return;
        setCoins(data.wallet.coins);
        setEquippedCosmetics(data.wallet.equippedSkin, data.wallet.equippedHat);
      })
      .catch(() => {});

    const onWalletUpdate = (e: Event) => {
      const custom = e as CustomEvent<{ coins?: number }>;
      if (typeof custom.detail?.coins === 'number') {
        setCoins(custom.detail.coins);
      }
    };
    window.addEventListener('octagon-wallet-updated', onWalletUpdate);
    return () => {
      active = false;
      window.removeEventListener('octagon-wallet-updated', onWalletUpdate);
    };
  }, [isLiveArena, pathname, setEquippedCosmetics]);

  // Never render the navigation bar inside live game routes
  if (isLiveArena) {
    return null;
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  }

  const navItems = [
    { href: '/lobby', label: t.nav.lobby, icon: Swords },
    { href: '/shop', label: t.nav.shop, icon: ShoppingBag },
    { href: '/practice', label: t.nav.practice, icon: Crosshair },
    { href: '/leaderboard', label: t.nav.leaderboard, icon: Trophy },
    {
      href: profile.username ? `/profile/${profile.username}` : '/profile',
      label: t.nav.profile,
      icon: User,
    },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-blue-500/20 bg-[#070b18]/90 backdrop-blur-md safe-top">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 safe-x">
        <Link href="/lobby" className="flex items-center gap-2.5 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-400 text-slate-950 font-black shadow-[0_0_20px_rgba(0,229,255,0.35)]">
            <Shield className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <span className="block text-sm font-black tracking-wider text-white group-hover:text-cyan-300 transition-colors">
              {t.brand.name}
            </span>
            <span className="hidden sm:block text-[11px] text-cyan-300/70">
              ARENA 3D ONLINE
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
                  active
                    ? 'bg-blue-600/25 text-cyan-300 border border-cyan-400/30'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="hidden sm:inline">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {coins !== null && (
            <Link
              href="/shop"
              title="Tus monedas · Ir a la Tienda"
              className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 font-mono text-xs font-black text-amber-300 hover:bg-amber-500/25 transition-colors"
            >
              <span>🪙</span>
              <span>{coins}</span>
            </Link>
          )}
          <Link
            href={profile.username ? `/profile/${profile.username}` : '/profile'}
            className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-2 py-1 hover:border-cyan-400/40 transition-colors"
          >
            <AvatarBadge avatar={profile.avatar} username={profile.username} size="sm" />
            <span className="hidden md:inline text-xs font-semibold text-slate-100 max-w-[120px] truncate">
              {profile.username ?? 'Piloto'}
            </span>
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            aria-label={t.auth.signOut}
            title={t.auth.signOut}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
