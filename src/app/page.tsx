import { redirect } from 'next/navigation';
import { TrayApp } from '@/components/TrayApp';
import { isEmailAllowed, isSupabaseConfigured } from '@/lib/env';
import { getStore } from '@/lib/store';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const supabaseEnabled = isSupabaseConfigured();
  let userId = 'local-user';
  let userEmail: string | null = null;

  if (supabaseEnabled) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !isEmailAllowed(user.email)) {
      redirect('/login');
    }
    userId = user.id;
    userEmail = user.email ?? null;
  }

  const store = getStore();
  const [activeItems, archivedItems] = await Promise.all([
    store.listItems(userId, { view: 'active' }),
    store.listItems(userId, { view: 'archive' }),
  ]);

  return (
    <TrayApp
      initialItems={[...activeItems, ...archivedItems]}
      mode={supabaseEnabled ? 'supabase' : 'local'}
      userEmail={userEmail}
    />
  );
}
