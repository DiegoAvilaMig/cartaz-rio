import { NextRequest, NextResponse } from 'next/server';
import { ensureDailyFreshness, getCatalogSnapshot } from '@/lib/events-service';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const awaitSync = request.nextUrl.searchParams.get('awaitSync') === '1';
  const triggered = await ensureDailyFreshness({ waitMs: awaitSync ? 6000 : 3500 });
  const snapshot = await getCatalogSnapshot();

  return NextResponse.json({
    ...snapshot,
    dailyCheckTriggered: triggered,
  });
}
