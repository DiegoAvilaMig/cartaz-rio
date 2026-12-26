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
      mode: 'weekly-deep',
      executionId,
    });

    revalidatePath('/');

    return NextResponse.json({
      ok: true,
      mode: 'weekly-deep',
      syncedAt: syncMeta.lastSyncAt,
      lastDailyCheckAt: syncMeta.lastDailyCheckAt,
      lastWeeklyDeepSyncAt: syncMeta.lastWeeklyDeepSyncAt,
      nextWeeklyDeepSyncAt: syncMeta.nextWeeklyDeepSyncAt,
      totalChecked: syncMeta.totalChecked ?? 0,
      totalScraped: syncMeta.totalScraped,
      newEventsCount: syncMeta.newEventsCount,
      promotedCount: syncMeta.promotedCount ?? 0,
      promotedTitles: syncMeta.promotedTitles ?? [],
      verifiedUpcomingCount: syncMeta.verifiedUpcomingCount ?? 0,
      flaggedEventsCount: syncMeta.flaggedEventsCount ?? 0,
      totalCatalog: events.length,
      sources: syncMeta.sources,
      historyCount: syncMeta.history?.length ?? 0,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Falha na busca aprofundada semanal' },
      { status: 500 },
    );
  }
}
