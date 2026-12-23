import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { HomeLandingClient } from '@/components/home/HomeLandingClient';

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

  return <HomeLandingClient />;
}
