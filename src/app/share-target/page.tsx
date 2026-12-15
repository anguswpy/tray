import { redirect } from 'next/navigation';
import { getActiveUserId, getStore } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function ShareTargetPage({
  searchParams,
}: {
  searchParams: Promise<{ title?: string; text?: string; url?: string }>;
}) {
  const params = await searchParams;
  const combined = [params.title, params.text, params.url]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join('\n')
    .trim();

  const userId = await getActiveUserId();
  if (!userId) {
    if (combined) {
      redirect(`/?shareText=${encodeURIComponent(combined)}`);
    }
    redirect('/');
  }

  if (combined) {
    await getStore().createTextItem(userId, {
      content: combined,
      title: params.title?.trim() || null,
    });
    redirect('/?shared=1');
  }

  redirect('/');
}
