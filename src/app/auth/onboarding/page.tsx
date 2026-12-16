import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { OnboardingForm } from '@/components/auth/OnboardingForm';

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('username, avatar')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.username) {
    redirect('/lobby');
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-octagon-grid px-4 py-10 safe-top safe-bottom">
      <OnboardingForm
        userId={user.id}
        initialUsername={profile?.username}
        initialAvatar={profile?.avatar}
      />
    </main>
  );
}
