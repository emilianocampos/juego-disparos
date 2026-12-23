'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { useRouter } from 'next/navigation';
import { Loader2, Mail, Lock, ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { t } from '@/lib/i18n';

interface GoogleCredentialResponse {
  credential?: string;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (res: GoogleCredentialResponse) => void;
            nonce?: string;
            ux_mode?: 'popup' | 'redirect';
            auto_select?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              type?: 'standard' | 'icon';
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              width?: number;
              locale?: string;
            }
          ) => void;
        };
      };
    };
  }
}

async function generateNoncePair(): Promise<[string, string]> {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const rawNonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(rawNonce)
  );
  const hashedNonce = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
  return [rawNonce, hashedNonce];
}

function purgeStaleSupabaseCookies() {
  if (typeof document === 'undefined') return;
  document.cookie.split(';').forEach((raw) => {
    const name = raw.split('=')[0]?.trim();
    if (name && name.startsWith('sb-')) {
      document.cookie = `${name}=; path=/; max-age=0`;
    }
  });
}

const DEFAULT_GOOGLE_CLIENT_ID =
  '802679283351-1e2898am7gp0h453sd1lt6hlejptgk3u.apps.googleusercontent.com';

export function AuthForm({ onGoogleReady }: { onGoogleReady?: () => void } = {}) {
  const router = useRouter();
  const googleClientId =
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || DEFAULT_GOOGLE_CLIENT_ID;
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const [gisFailed, setGisFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const googleBtnRef = useRef<HTMLDivElement>(null);
  const rawNonceRef = useRef<string>('');

  const finishPostAuthRedirect = useCallback(
    async (userId: string) => {
      const supabase = createClient();
      const { data: profile } = await supabase
        .from('profiles')
        .select('username')
        .eq('id', userId)
        .maybeSingle();

      if (!profile?.username) {
        router.push('/auth/onboarding');
      } else {
        const params = new URLSearchParams(window.location.search);
        const nextParam = params.get('next');
        const target = nextParam && nextParam.startsWith('/') ? nextParam : '/lobby';
        router.push(target);
      }
      router.refresh();
    },
    [router]
  );

  const initGoogleIdentity = useCallback(async () => {
    if (!googleClientId || !window.google?.accounts?.id || !googleBtnRef.current) {
      return;
    }

    const [rawNonce, hashedNonce] = await generateNoncePair();
    rawNonceRef.current = rawNonce;

    window.google.accounts.id.initialize({
      client_id: googleClientId,
      nonce: hashedNonce,
      ux_mode: 'popup',
      callback: async (response: GoogleCredentialResponse) => {
        if (!response.credential) return;
        setError(null);
        setGoogleLoading(true);
        try {
          purgeStaleSupabaseCookies();
          const supabase = createClient();
          const { data, error: idTokenErr } = await supabase.auth.signInWithIdToken({
            provider: 'google',
            token: response.credential,
            nonce: rawNonceRef.current,
          });

          if (idTokenErr || !data.user) {
            setError(idTokenErr?.message ?? 'No se pudo validar la cuenta de Google.');
            setGoogleLoading(false);
            return;
          }

          await finishPostAuthRedirect(data.user.id);
        } catch {
          setError(t.common.errorGeneric);
          setGoogleLoading(false);
        }
      },
    });

    googleBtnRef.current.innerHTML = '';
    const containerWidth = Math.min(380, Math.max(260, googleBtnRef.current.offsetWidth || 340));
    window.google.accounts.id.renderButton(googleBtnRef.current, {
      type: 'standard',
      theme: 'filled_black',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      width: containerWidth,
      locale: 'es-419',
    });
    setGisReady(true);
  }, [finishPostAuthRedirect, googleClientId]);

  useEffect(() => {
    if (!googleClientId || gisReady || gisFailed) {
      onGoogleReady?.();
    }
  }, [gisFailed, gisReady, googleClientId, onGoogleReady]);

  useEffect(() => {
    if (googleClientId && window.google?.accounts?.id) {
      initGoogleIdentity();
    }
    const fallbackTimer = setTimeout(() => {
      if (!window.google?.accounts?.id) {
        setGisFailed(true);
      }
    }, 3200);
    return () => clearTimeout(fallbackTimer);
  }, [googleClientId, initGoogleIdentity]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);

    try {
      const supabase = createClient();

      if (mode === 'signin') {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          setError(signInError.message);
          return;
        }
        if (data.user) {
          await finishPostAuthRedirect(data.user.id);
        }
      } else {
        const origin = window.location.origin;
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${origin}/auth/callback`,
          },
        });
        if (signUpError) {
          if (signUpError.message.toLowerCase().includes('rate limit')) {
            setError(
              'Límite de mails de Supabase alcanzado (2 por hora en plan gratis). Desactivá "Confirm email" en Supabase → Authentication → Providers → Email.'
            );
          } else {
            setError(signUpError.message);
          }
          return;
        }
        if (data.session) {
          router.push('/auth/onboarding');
          router.refresh();
        } else {
          setMessage(t.auth.checkEmail);
        }
      }
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setGoogleLoading(true);
    try {
      purgeStaleSupabaseCookies();
      const supabase = createClient();
      const origin = window.location.origin;
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${origin}/auth/callback`,
        },
      });
      if (oauthError) {
        setError(oauthError.message);
        setGoogleLoading(false);
      }
    } catch {
      setError(t.common.errorGeneric);
      setGoogleLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-blue-500/25 bg-[#0c1224]/90 p-6 sm:p-8 shadow-[0_0_50px_rgba(37,65,178,0.25)] backdrop-blur-xl">
      {googleClientId && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={() => {
            initGoogleIdentity();
          }}
        />
      )}

      <div className="mb-6 text-center">
        <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
          {mode === 'signin' ? t.auth.signInTitle : t.auth.signUpTitle}
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-slate-400">
          {t.brand.tagline}
        </p>
      </div>

      {googleClientId && !gisFailed ? (
        <div className="relative flex min-h-[44px] w-full flex-col items-center justify-center">
          <div
            ref={googleBtnRef}
            className={`flex w-full justify-center overflow-hidden rounded-xl ${
              googleLoading ? 'pointer-events-none opacity-50' : ''
            }`}
          />
          {(!gisReady || googleLoading) && (
            <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-semibold text-slate-200">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
              <span>{googleLoading ? 'Ingresando con Google...' : 'Cargando Google...'}</span>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={googleLoading || loading}
          className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-white hover:bg-white/10 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
        >
          {googleLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
          ) : (
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.29 14.28A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.28v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l4-3.1Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l4 3.1C6.23 6.88 8.88 4.77 12 4.77Z"
              />
            </svg>
          )}
          <span>{t.auth.googleButton}</span>
        </button>
      )}

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-white/10" />
        <span className="text-xs uppercase tracking-widest text-slate-500">
          {t.auth.orDivider}
        </span>
        <div className="h-px flex-1 bg-white/10" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-slate-300">
            {t.auth.emailLabel}
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.auth.emailPlaceholder}
              className="w-full rounded-xl border border-white/10 bg-[#070b18] py-3 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
            />
          </div>
        </div>

        <div>
          <label htmlFor="password" className="mb-1.5 block text-xs font-semibold text-slate-300">
            {t.auth.passwordLabel}
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="password"
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.auth.passwordPlaceholder}
              className="w-full rounded-xl border border-white/10 bg-[#070b18] py-3 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        {message && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            {message}
          </div>
        )}

        <button
          type="submit"
          disabled={loading || googleLoading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-400 px-4 py-3 text-sm font-black tracking-wide text-slate-950 shadow-[0_0_25px_rgba(0,229,255,0.35)] hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <>
              <span>{mode === 'signin' ? t.auth.signInButton : t.auth.signUpButton}</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-5 text-center">
        <button
          type="button"
          onClick={() => {
            setMode(mode === 'signin' ? 'signup' : 'signin');
            setError(null);
            setMessage(null);
          }}
          className="text-xs font-medium text-cyan-300/90 hover:text-cyan-200 transition-colors cursor-pointer"
        >
          {mode === 'signin' ? t.auth.switchToSignUp : t.auth.switchToSignIn}
        </button>
      </div>
    </div>
  );
}
