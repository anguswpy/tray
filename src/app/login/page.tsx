import { isSupabaseConfigured } from '@/lib/env';
import { LoginClient } from '@/components/LoginClient';

export default function LoginPage() {
  const supabaseEnabled = isSupabaseConfigured();
  return <LoginClient supabaseEnabled={supabaseEnabled} />;
}
