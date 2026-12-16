'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { AVATAR_PRESETS } from '@/game/constants';
import { t } from '@/lib/i18n';

interface ProfileEditorProps {
  userId: string;
  currentAvatar: string | null;
}

export function ProfileEditor({ userId, currentAvatar }: ProfileEditorProps) {
  const router = useRouter();
  const [selected, setSelected] = useState(currentAvatar ?? AVATAR_PRESETS[0].id);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar: selected })
        .eq('id', userId);

      if (updateError) {
        setError(updateError.message);
        return;
      }

      setSaved(true);
      router.refresh();
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0c1224]/80 p-5 space-y-4">
      <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
        {t.profile.editProfile}
      </h2>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
        {AVATAR_PRESETS.map((preset) => {
          const isSelected = selected === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setSelected(preset.id);
                setSaved(false);
              }}
              className={`relative flex flex-col items-center gap-1 rounded-xl border p-2.5 transition-all cursor-pointer ${
                isSelected
                  ? 'border-cyan-400 bg-cyan-400/10'
                  : 'border-white/10 bg-[#070b18] hover:border-white/25'
              }`}
            >
              {isSelected && (
                <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-cyan-400 text-slate-950">
                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                </span>
              )}
              <span className="text-xl" style={{ color: preset.color }}>
                {preset.glyph}
              </span>
              <span className="text-[10px] text-slate-400">{preset.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <p className="text-xs text-rose-300">{error}</p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || selected === currentAvatar}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Guardar emblema
        </button>
        {saved && (
          <span className="text-xs font-medium text-emerald-400">{t.profile.saved}</span>
        )}
      </div>
    </div>
  );
}
