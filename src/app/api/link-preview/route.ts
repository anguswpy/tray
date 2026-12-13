import { NextRequest, NextResponse } from 'next/server';
import { detectTextKind } from '@/lib/detect';
import { enrichUrlMeta } from '@/lib/link-preview';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const raw = typeof body.url === 'string' ? body.url.trim() : '';
    if (!raw) {
      return NextResponse.json({ error: 'URL is required' }, { status: 400 });
    }
    const detected = detectTextKind(raw);
    if (detected.kind !== 'link' || !detected.url || !detected.urlMeta) {
      return NextResponse.json({ url: null, urlMeta: null });
    }
    const urlMeta = await enrichUrlMeta(detected.url, detected.urlMeta);
    return NextResponse.json({ url: detected.url, urlMeta });
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
