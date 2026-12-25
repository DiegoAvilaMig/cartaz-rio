import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { runFullSync } from '@/lib/events-service';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const secret = process.env.SYNC_CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: 'SYNC_CRON_SECRET não configurado' },
      { status: 500 },
    );
  }

  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const executionId = request.headers.get('x-sync-run-id') ?? undefined;
    const { events, syncMeta } = await runFullSync({
      scheduled: true,
      executionId,
    });

    revalidatePath('/');

    return NextResponse.json({
      ok: true,
      syncedAt: syncMeta.lastSyncAt,
      totalScraped: syncMeta.totalScraped,
      newEventsCount: syncMeta.newEventsCount,
      totalCatalog: events.length,
      sources: syncMeta.sources,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Falha na sincronização diária' },
      { status: 500 },
    );
  }
}
