import { PublicShareView } from '@/components/PublicShareView';
import { getStore } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function PublicSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const initialData = await getStore().getPublicShare(token, true);
  return <PublicShareView token={token} initialData={initialData} />;
}
