import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { isRioWednesday } from '@/lib/date-parser';
import { runFullSync } from '@/lib/events-service';
import type { SyncMode } from '@/types/event';

export const dynamic = 'force-dynamic';

function resolveMode(request: NextRequest): SyncMode {
  const raw =
    request.nextUrl.searchParams.get('mode') ??
    request.headers.get('x-sync-mode') ??
    '';
  if (raw === 'daily-light' || raw === 'weekly-deep') {
    return raw;
  }
  return isRioWednesday() ? 'weekly-deep' : 'daily-light';
}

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
    const mode = resolveMode(request);
    const executionId = request.headers.get('x-sync-run-id') ?? undefined;
    const { events, syncMeta } = await runFullSync({
      scheduled: true,
      mode,
      executionId,
    });

    revalidatePath('/');

    return NextResponse.json({
      ok: true,
      mode,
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
      { error: error instanceof Error ? error.message : 'Falha na sincronização diária' },
      { status: 500 },
    );
  }
}
