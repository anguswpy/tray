import { TrayApp } from '@/components/TrayApp';
import { isEmailAllowed, isSupabaseConfigured } from '@/lib/env';
import { getStore } from '@/lib/store';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const supabaseEnabled = isSupabaseConfigured();

  if (supabaseEnabled) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !isEmailAllowed(user.email)) {
      return <TrayApp initialItems={[]} mode="guest" userEmail={null} />;
    }

    const store = getStore();
    const [activeItems, archivedItems] = await Promise.all([
      store.listItems(user.id, { view: 'active' }),
      store.listItems(user.id, { view: 'archive' }),
    ]);

    return (
      <TrayApp
        initialItems={[...activeItems, ...archivedItems]}
        mode="supabase"
        userEmail={user.email ?? null}
      />
    );
  }

  const store = getStore();
  const [activeItems, archivedItems] = await Promise.all([
    store.listItems('local-user', { view: 'active' }),
    store.listItems('local-user', { view: 'archive' }),
  ]);

  return (
    <TrayApp
      initialItems={[...activeItems, ...archivedItems]}
      mode="local"
      userEmail={null}
    />
  );
}
