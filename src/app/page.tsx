import { redirect } from 'next/navigation';
import { Shield, Crosshair, Layers, Trophy } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { AuthForm } from '@/components/auth/AuthForm';
import { t } from '@/lib/i18n';

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('username')
      .eq('id', user.id)
      .maybeSingle();

    if (!profile?.username) {
      redirect('/auth/onboarding');
    }
    redirect('/lobby');
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-octagon-grid px-4 py-10 safe-top safe-bottom">
      <div className="mx-auto grid w-full max-w-5xl items-center gap-10 lg:grid-cols-2">
        <section className="space-y-6 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3.5 py-1 text-xs font-bold tracking-wider text-cyan-300">
            <Shield className="h-3.5 w-3.5" />
            ARENA OCTOGONAL 3D · MULTIJUGADOR
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-white leading-[1.05]">
            OCTAGON{' '}
            <span className="bg-gradient-to-r from-blue-400 via-cyan-300 to-rose-400 bg-clip-text text-transparent">
              LASER
            </span>
          </h1>

          <p className="mx-auto max-w-lg text-sm sm:text-base text-slate-300 lg:mx-0">
            {t.brand.tagline} Memorizá a tus rivales en 4 segundos, movete a ciegas,
            bloqueá tu disparo y sobreviví mientras el piso se derrumba bajo tus pies.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-xl border border-white/10 bg-[#0c1224]/70 p-3.5 text-left">
              <Crosshair className="h-5 w-5 text-cyan-400 mb-2" />
              <p className="text-xs font-bold text-white">Show → Hide → Reveal</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Disparo a ciegas con servidor autoritativo anti-trampa.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0c1224]/70 p-3.5 text-left">
              <Layers className="h-5 w-5 text-blue-400 mb-2" />
              <p className="text-xs font-bold text-white">Piso Colapsable 3D</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Anillos octogonales que caen con físicas reales cada ronda.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0c1224]/70 p-3.5 text-left">
              <Trophy className="h-5 w-5 text-rose-400 mb-2" />
              <p className="text-xs font-bold text-white">Modo Ranked</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                De Madera a Diamante Rojo (Top 50 élite).
              </p>
            </div>
          </div>
        </section>

        <section className="flex justify-center lg:justify-end">
          <AuthForm />
        </section>
      </div>
    </main>
  );
}
