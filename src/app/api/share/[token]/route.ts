import { NextRequest, NextResponse } from 'next/server';
import { getStore } from '@/lib/store';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const result = await getStore().getPublicShare(token, false);
  return NextResponse.json(result);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  let password: string | undefined;
  try {
    const body = await request.json();
    if (typeof body?.password === 'string') password = body.password;
  } catch {
    // empty body is fine for burn reveal
  }
  const result = await getStore().revealBurnShare(token, password);
  if (result.status === 'requires_password') {
    return NextResponse.json({ ...result, error: 'Incorrect password' }, { status: 401 });
  }
  return NextResponse.json(result);
}
