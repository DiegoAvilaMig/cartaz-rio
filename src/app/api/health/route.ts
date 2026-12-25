import { NextResponse } from 'next/server';
import { getStorageInfo } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    ok: true,
    ...getStorageInfo(),
    timestamp: new Date().toISOString(),
  });
}
