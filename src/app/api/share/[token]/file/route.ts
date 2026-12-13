import { NextRequest, NextResponse } from 'next/server';
import { getStore } from '@/lib/store';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const { searchParams } = new URL(request.url);
  const ticket = searchParams.get('ticket');
  const download = searchParams.get('download') === '1';

  const payload = await getStore().readPublicShareFile(token, ticket);
  if (!payload) {
    return NextResponse.json({ error: 'File unavailable' }, { status: 404 });
  }

  const disposition = download ? 'attachment' : 'inline';
  const encodedName = encodeURIComponent(payload.fileName);

  return new NextResponse(new Uint8Array(payload.buffer), {
    status: 200,
    headers: {
      'Content-Type': payload.mimeType,
      'Content-Disposition': `${disposition}; filename*=UTF-8''${encodedName}`,
      'Cache-Control': 'no-store',
    },
  });
}
