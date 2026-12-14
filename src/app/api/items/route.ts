import { NextRequest, NextResponse } from 'next/server';
import { getActiveUserId, getStore } from '@/lib/store';
import type { ItemKind, ViewMode } from '@/lib/types';

const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

export async function GET(request: NextRequest) {
  const userId = await getActiveUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const view = (searchParams.get('view') as ViewMode | null) ?? 'active';
  const q = searchParams.get('q') ?? undefined;
  const tag = searchParams.get('tag') ?? undefined;
  const kind = (searchParams.get('kind') as ItemKind | 'all' | null) ?? 'all';

  const items = await getStore().listItems(userId, { view, q, tag, kind });
  return NextResponse.json({ items });
}

export async function POST(request: NextRequest) {
  const userId = await getActiveUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const contentType = request.headers.get('content-type') || '';
  const store = getStore();

  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    const files = formData.getAll('file').filter((v): v is File => v instanceof File);
    const title = formData.get('title')?.toString() ?? null;
    const tagsRaw = formData.get('tags')?.toString() ?? '';
    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    if (files.length === 0) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    const created = [];
    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: `${file.name} exceeds 50 MB limit` },
          { status: 413 }
        );
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const item = await store.createFileItem(
        userId,
        {
          buffer,
          fileName: file.name || 'upload',
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
        },
        { title: files.length === 1 ? title : null, tags }
      );
      created.push(item);
    }

    return NextResponse.json(
      { item: created[0], items: created },
      { status: 201 }
    );
  }

  try {
    const body = await request.json();
    const content = typeof body.content === 'string' ? body.content : '';
    if (!content.trim()) {
      return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    }

    const item = await store.createTextItem(userId, {
      content,
      title: typeof body.title === 'string' ? body.title : null,
      tags: Array.isArray(body.tags) ? body.tags : [],
      kind: body.kind,
      language: body.language,
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const userId = await getActiveUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const reseed = new URL(request.url).searchParams.get('reseed') !== '0';
  const store = getStore();
  const [active, archived] = await Promise.all([
    store.listItems(userId, { view: 'active' }),
    store.listItems(userId, { view: 'archive' }),
  ]);

  await Promise.all(
    [...active, ...archived].map((item) => store.deleteItem(userId, item.id))
  );

  if (!reseed) {
    return NextResponse.json({ cleared: true, items: [] });
  }

  const welcome = await store.createTextItem(userId, {
    title: 'Welcome to Tray',
    content:
      '# Welcome to Tray\nYour personal cross-device scratchpad & file drop.\n\n- Press `Cmd/Ctrl+V` anywhere to paste text, links, or screenshots\n- Drag & drop any file or PDF onto the canvas\n- Click **Share** on any item for a public link + QR code',
    tags: ['welcome', 'tips'],
  });
  const snippet = await store.createTextItem(userId, {
    title: 'Quick clipboard helper',
    content: `export async function copyToClipboard(text: string) {\n  await navigator.clipboard.writeText(text);\n}`,
    tags: ['code'],
  });
  const pinned = await store.updateItem(userId, welcome.id, { pinned: true });

  return NextResponse.json({
    cleared: true,
    items: [pinned ?? welcome, snippet],
  });
}
