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
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const result = await getStore().revealBurnShare(token);
  return NextResponse.json(result);
}
