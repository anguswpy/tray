import { NextRequest, NextResponse } from 'next/server';
import { getActiveUserId, getStore } from '@/lib/store';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getActiveUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const payload = await getStore().readFile(userId, id);
  if (!payload) {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }

  const download = new URL(request.url).searchParams.get('download') === '1';
  const disposition = download ? 'attachment' : 'inline';
  const encodedName = encodeURIComponent(payload.fileName);

  return new NextResponse(new Uint8Array(payload.buffer), {
    status: 200,
    headers: {
      'Content-Type': payload.mimeType,
      'Content-Disposition': `${disposition}; filename*=UTF-8''${encodedName}`,
      'Cache-Control': 'private, max-age=60',
    },
  });
}
