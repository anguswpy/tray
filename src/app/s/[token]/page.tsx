import type { Metadata } from 'next';
import { PublicShareView } from '@/components/PublicShareView';
import { getStore } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const data = await getStore().getPublicShare(token, false);

  if (data.status === 'requires_password' || data.status === 'requires_reveal') {
    return {
      title: 'Protected Share · Tray',
      description: 'This shared item is protected. Open the link to view it.',
      openGraph: {
        title: 'Protected Share · Tray',
        description: 'This shared item is protected. Open the link to view it.',
      },
    };
  }

  if (data.status === 'ready' && data.item) {
    const title = data.item.title || data.item.fileName || 'Shared via Tray';
    const desc =
      data.item.content?.slice(0, 140) ||
      `${data.item.kind.toUpperCase()} shared via Tray`;
    return {
      title: `${title} · Tray`,
      description: desc,
      openGraph: {
        title: `${title} · Tray`,
        description: desc,
      },
      twitter: {
        card: 'summary_large_image',
        title: `${title} · Tray`,
        description: desc,
      },
    };
  }

  return {
    title: 'Tray Share',
    description: 'Shared via Tray — Personal Scratchpad & File Drop.',
  };
}

export default async function PublicSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const initialData = await getStore().getPublicShare(token, true);
  return <PublicShareView token={token} initialData={initialData} />;
}
