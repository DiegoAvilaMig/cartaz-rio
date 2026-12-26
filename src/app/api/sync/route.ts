import { NextRequest, NextResponse } from 'next/server';
import { runFullSync } from '@/lib/events-service';
import type { SyncMode } from '@/types/event';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const rawMode = request.nextUrl.searchParams.get('mode');
    const mode: SyncMode = rawMode === 'daily-light' ? 'daily-light' : 'weekly-deep';
    const result = await runFullSync({ scheduled: false, mode });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Falha ao atualizar fontes' },
      { status: 500 },
    );
  }
}
