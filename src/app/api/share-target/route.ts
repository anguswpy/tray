import { NextRequest, NextResponse } from 'next/server';
import { getActiveUserId, getStore } from '@/lib/store';

export async function POST(request: NextRequest) {
  const userId = await getActiveUserId();
  const formData = await request.formData();

  const title = formData.get('title');
  const text = formData.get('text');
  const url = formData.get('url');
  const files = formData
    .getAll('files')
    .filter((f): f is File => f instanceof File && f.size > 0);

  const combined = [title, text, url]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join('\n')
    .trim();

  if (!userId) {
    const dest = combined
      ? `/?shareText=${encodeURIComponent(combined)}`
      : '/?shared=0';
    return NextResponse.redirect(new URL(dest, request.url), 303);
  }

  const store = getStore();
  for (const file of files) {
    const buffer = Buffer.from(await file.arrayBuffer());
    await store.createFileItem(userId, {
      fileName: file.name || 'shared-file',
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      buffer,
    });
  }

  if (combined) {
    await store.createTextItem(userId, {
      content: combined,
      title: typeof title === 'string' && title.trim() ? title.trim() : null,
    });
  }

  return NextResponse.redirect(new URL('/?shared=1', request.url), 303);
}
