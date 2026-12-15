import { NextRequest, NextResponse } from 'next/server';
import { getActiveUserId, getStore } from '@/lib/store';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getActiveUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const body = await request.json();
    const updated = await getStore().updateShare(userId, id, {
      enabled: Boolean(body.enabled),
      expiresIn: body.expiresIn,
      burnAfterView: body.burnAfterView,
      regenerate: Boolean(body.regenerate),
      password: body.password,
      customSlug: body.customSlug,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json({ item: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid request body';
    const status = msg.includes('already in use') ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
