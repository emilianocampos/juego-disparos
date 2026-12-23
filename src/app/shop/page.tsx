import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { AppHeader } from '@/components/ui/AppHeader';
import { ShopClient } from '@/components/shop/ShopClient';
import { getOrInitPlayerWallet } from '@/lib/game/walletServer';
import type { Profile } from '@/lib/supabase/types';

export const dynamic = 'force-dynamic';

export default async function ShopPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/');
  }

  const { data: profileData } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (!profileData?.username) {
    redirect('/auth/onboarding');
  }

  const wallet = await getOrInitPlayerWallet(user.id);

  return (
    <div className="flex flex-1 flex-col bg-octagon-grid">
      <AppHeader profile={profileData as Profile} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8 safe-x safe-bottom">
        <ShopClient initialWallet={wallet} />
      </main>
    </div>
  );
}
