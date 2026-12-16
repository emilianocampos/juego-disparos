import { createClient } from '@/lib/supabase/server';
import { PracticeArenaClient } from '@/components/game/PracticeArenaClient';

export default async function PracticePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let username = 'Piloto';
  if (user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('username')
      .eq('id', user.id)
      .maybeSingle();
    if (profile?.username) {
      username = profile.username;
    }
  }

  return <PracticeArenaClient username={username} />;
}
