import { redirect } from 'next/navigation';
import { getActiveUserId, getStore } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function ShareTargetPage({
  searchParams,
}: {
  searchParams: Promise<{ title?: string; text?: string; url?: string }>;
}) {
  const userId = await getActiveUserId();
  if (!userId) {
    redirect('/login');
  }

  const params = await searchParams;
  const combined = [params.title, params.text, params.url]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join('\n');

  if (combined.trim()) {
    await getStore().createTextItem(userId, {
      content: combined.trim(),
      title: params.title?.trim() || null,
    });
  }

  redirect('/');
}
