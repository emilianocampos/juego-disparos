'use client';

import { useCallback, useEffect, useState } from 'react';
import { Shield, Crosshair, Layers, Trophy } from 'lucide-react';
import { AuthForm } from '@/components/auth/AuthForm';
import { GameLoader, type LoaderTaskItem } from '@/components/ui/GameLoader';
import { createClient } from '@/lib/supabase/client';
import { t } from '@/lib/i18n';

interface BootStepState {
  fonts: boolean;
  supabase: boolean;
  webgl: boolean;
  physicsAndSkins: boolean;
  google: boolean;
}

export function HomeLandingClient() {
  const [steps, setSteps] = useState<BootStepState>({
    fonts: false,
    supabase: false,
    webgl: false,
    physicsAndSkins: false,
    google: false,
  });
  const [revealReady, setRevealReady] = useState(false);

  const handleGoogleReady = useCallback(() => {
    setSteps((prev) => (prev.google ? prev : { ...prev, google: true }));
  }, []);

  // Measure REAL async initialization of fonts, Supabase, WebGL Three.js, and Rapier WASM + 3D Skins
  useEffect(() => {
    let active = true;

    // 1. Web Fonts readiness
    const fontsPromise =
      typeof document !== 'undefined' && 'fonts' in document
        ? document.fonts.ready
        : Promise.resolve();
    fontsPromise
      .catch(() => {})
      .finally(() => {
        if (active) setSteps((s) => ({ ...s, fonts: true }));
      });

    // 2. Real Supabase Auth client check
    const supabase = createClient();
    supabase.auth
      .getSession()
      .catch(() => {})
      .finally(() => {
        if (active) setSteps((s) => ({ ...s, supabase: true }));
      });

    // 3. Real Three.js & React Three Fiber WebGL bundle preload
    Promise.all([import('three'), import('@react-three/fiber')])
      .catch(() => {})
      .finally(() => {
        if (active) setSteps((s) => ({ ...s, webgl: true }));
      });

    // 4. Real Rapier 3D Physics WASM & 3D Skins preload
    Promise.all([
      import('@react-three/rapier'),
      import('@/game/scene/SkinModels'),
    ])
      .catch(() => {})
      .finally(() => {
        if (active) setSteps((s) => ({ ...s, physicsAndSkins: true }));
      });

    return () => {
      active = false;
    };
  }, []);

  // Real weighted progress across all 5 genuine subsystems (sums to exact 100%)
  const realProgress =
    (steps.fonts ? 15 : 0) +
    (steps.supabase ? 20 : 0) +
    (steps.webgl ? 20 : 0) +
    (steps.physicsAndSkins ? 20 : 0) +
    (steps.google ? 25 : 0);

  const allComplete =
    steps.fonts &&
    steps.supabase &&
    steps.webgl &&
    steps.physicsAndSkins &&
    steps.google;

  useEffect(() => {
    if (!allComplete) return;
    const timer = setTimeout(() => {
      setRevealReady(true);
    }, 180);
    return () => clearTimeout(timer);
  }, [allComplete]);

  const currentSubtitle = !steps.fonts
    ? 'Cargando tipografías e interfaz...'
    : !steps.supabase
      ? 'Conectando con servidor Supabase...'
      : !steps.webgl
        ? 'Inicializando motor gráfico WebGL 3D...'
        : !steps.physicsAndSkins
          ? 'Precargando físicas Rapier y skins 3D...'
          : !steps.google
            ? 'Cargando botón de Continuar con Google...'
            : '¡Todo listo!';

  const loaderTasks: LoaderTaskItem[] = [
    { id: 'fonts', label: 'Interfaz y fuentes', done: steps.fonts },
    { id: 'supabase', label: 'Servidor Supabase', done: steps.supabase },
    { id: 'webgl', label: 'Motor 3D WebGL', done: steps.webgl },
    { id: 'physics', label: 'Físicas y Skins 3D', done: steps.physicsAndSkins },
    { id: 'google', label: 'Acceso con Google', done: steps.google },
  ];

  return (
    <>
      <GameLoader
        visible={!revealReady}
        progress={realProgress}
        subtitle={currentSubtitle}
        tasks={loaderTasks}
      />

      <main
        className={`flex flex-1 flex-col items-center justify-center bg-octagon-grid px-4 py-10 safe-top safe-bottom transition-opacity duration-400 ${
          revealReady ? 'opacity-100' : 'opacity-0'
        }`}
      >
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
              bloqueá tu disparo y sobreviví mientras el piso se derrumba sobre la lava.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="rounded-xl border border-white/10 bg-[#0c1224]/70 p-3.5 text-left">
                <Crosshair className="h-5 w-5 text-cyan-400 mb-2" />
                <p className="text-xs font-bold text-white">
                  Visible → Oculto → Revelación
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Disparo a ciegas con servidor autoritativo anti-trampa.
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0c1224]/70 p-3.5 text-left">
                <Layers className="h-5 w-5 text-blue-400 mb-2" />
                <p className="text-xs font-bold text-white">Piso Colapsable + Lava</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Anillos octogonales que se queman y caen cada ronda.
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0c1224]/70 p-3.5 text-left">
                <Trophy className="h-5 w-5 text-rose-400 mb-2" />
                <p className="text-xs font-bold text-white">Ranked & Tienda 3D</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Ganá monedas y desbloqueá skins legendarias y sombreros.
                </p>
              </div>
            </div>
          </section>

          <section className="flex justify-center lg:justify-end">
            <AuthForm onGoogleReady={handleGoogleReady} />
          </section>
        </div>
      </main>
    </>
  );
}
