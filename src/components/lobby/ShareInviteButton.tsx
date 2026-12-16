'use client';

import { useState } from 'react';
import { Check, Copy, Share2, MessageCircle } from 'lucide-react';

interface ShareInviteButtonProps {
  code: string;
  roomName: string;
}

export function ShareInviteButton({ code, roomName }: ShareInviteButtonProps) {
  const [copied, setCopied] = useState(false);

  function getInviteUrl() {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/room/${code}`;
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(getInviteUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  }

  async function handleNativeShare() {
    const url = getInviteUrl();
    const text = `¡Sumate a mi sala "${roomName}" en OCTAGON LASER! Código: ${code}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: 'OCTAGON LASER', text, url });
        return;
      } catch {
        // User cancelled
      }
    }
    handleCopy();
  }

  function handleWhatsApp() {
    const url = getInviteUrl();
    const text = encodeURIComponent(
      `¡Sumate a mi sala "${roomName}" en OCTAGON LASER! Código: ${code} → ${url}`
    );
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:border-cyan-400/50 hover:text-white transition-colors cursor-pointer"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            ¡Copiado!
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5 text-cyan-300" />
            Código: <span className="font-mono text-cyan-300">{code}</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={handleWhatsApp}
        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 transition-colors cursor-pointer"
      >
        <MessageCircle className="h-3.5 w-3.5" />
        WhatsApp
      </button>

      <button
        type="button"
        onClick={handleNativeShare}
        className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-400/10 px-3 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-400/20 transition-colors cursor-pointer"
      >
        <Share2 className="h-3.5 w-3.5" />
        Compartir
      </button>
    </div>
  );
}
