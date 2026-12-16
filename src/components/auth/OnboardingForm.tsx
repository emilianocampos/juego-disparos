'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, Sparkles } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { AVATAR_PRESETS } from '@/game/constants';
import { t } from '@/lib/i18n';

interface OnboardingFormProps {
  userId: string;
  initialUsername?: string | null;
  initialAvatar?: string | null;
}

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;

export function OnboardingForm({
  userId,
  initialUsername,
  initialAvatar,
}: OnboardingFormProps) {
  const router = useRouter();
  const [username, setUsername] = useState(initialUsername ?? '');
  const [avatar, setAvatar] = useState<string>(initialAvatar ?? AVATAR_PRESETS[0].id);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = username.trim();

    if (!USERNAME_REGEX.test(cleaned)) {
      setError(t.onboarding.invalidUsername);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const { error: upsertError } = await supabase.from('profiles').upsert(
        {
          id: userId,
          username: cleaned,
          avatar,
        },
        { onConflict: 'id' }
      );

      if (upsertError) {
        if (upsertError.code === '23505') {
          setError(t.onboarding.usernameTaken);
        } else {
          setError(upsertError.message);
        }
        return;
      }

      router.push('/lobby');
      router.refresh();
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-md rounded-2xl border border-blue-500/25 bg-[#0c1224]/90 p-6 sm:p-8 shadow-[0_0_50px_rgba(37,65,178,0.25)] backdrop-blur-xl space-y-6"
    >
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-400/15 text-cyan-300 border border-cyan-400/30">
          <Sparkles className="h-6 w-6" />
        </div>
        <h1 className="text-xl sm:text-2xl font-black text-white">
          {t.onboarding.title}
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-400">
          {t.onboarding.subtitle}
        </p>
      </div>

      <div>
        <label htmlFor="username" className="mb-1.5 block text-xs font-semibold text-slate-300">
          {t.onboarding.usernameLabel}
        </label>
        <input
          id="username"
          type="text"
          required
          minLength={3}
          maxLength={20}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder={t.onboarding.usernamePlaceholder}
          className="w-full rounded-xl border border-white/10 bg-[#070b18] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
        />
        <p className="mt-1.5 text-[11px] text-slate-400">
          {t.onboarding.usernameHint}
        </p>
      </div>

      <div>
        <span className="mb-2 block text-xs font-semibold text-slate-300">
          {t.onboarding.avatarLabel}
        </span>
        <div className="grid grid-cols-3 gap-2.5">
          {AVATAR_PRESETS.map((preset) => {
            const selected = avatar === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setAvatar(preset.id)}
                className={`relative flex flex-col items-center gap-1.5 rounded-xl border p-3 transition-all cursor-pointer ${
                  selected
                    ? 'border-cyan-400 bg-cyan-400/10 shadow-[0_0_18px_rgba(0,229,255,0.2)]'
                    : 'border-white/10 bg-[#070b18] hover:border-white/25'
                }`}
              >
                {selected && (
                  <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-cyan-400 text-slate-950">
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                )}
                <span className="text-2xl" style={{ color: preset.color }}>
                  {preset.glyph}
                </span>
                <span className="text-[11px] font-medium text-slate-300">
                  {preset.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-400 px-4 py-3 text-sm font-black tracking-wide text-slate-950 shadow-[0_0_25px_rgba(0,229,255,0.35)] hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : t.onboarding.saveButton}
      </button>
    </form>
  );
}
