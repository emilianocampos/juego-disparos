import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/lobby';

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      // Purge any leftover PKCE verifier cookies from previous OAuth attempts to keep headers tiny
      try {
        const cookieStore = await cookies();
        for (const c of cookieStore.getAll()) {
          if (c.name.includes('code-verifier')) {
            cookieStore.set(c.name, '', { path: '/', maxAge: 0 });
          }
        }
      } catch {
        // Ignore cookie cleanup errors
      }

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
          return NextResponse.redirect(`${origin}/auth/onboarding`);
        }
      }

      const safeNext = next.startsWith('/') ? next : '/lobby';
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
  }

  return NextResponse.redirect(`${origin}/?error=auth_callback_failed`);
}
