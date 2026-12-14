import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const forwarded = request.headers.get('x-forwarded-for');
  const realIp = request.headers.get('x-real-ip');
  let raw = forwarded ? forwarded.split(',')[0]?.trim() : realIp?.trim() || null;

  if (raw && raw.startsWith('::ffff:')) {
    raw = raw.slice(7);
  }

  if (!raw || raw === '127.0.0.1' || raw === '::1') {
    return NextResponse.json({ ip: null });
  }

  return NextResponse.json({ ip: raw });
}
