import { isEmailAllowed, isSupabaseConfigured } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { localStore } from './local-store';
import { supabaseStore } from './supabase-store';
import type { TrayStore } from './types';

export function getStore(): TrayStore {
  return isSupabaseConfigured() ? supabaseStore : localStore;
}

export async function getActiveUserId(): Promise<string | null> {
  if (!isSupabaseConfigured()) {
    return 'local-user';
  }
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isEmailAllowed(user.email)) {
    return null;
  }
  return user.id;
}
