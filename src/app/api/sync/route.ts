import { NextResponse } from 'next/server';
import { runFullSync } from '@/lib/events-service';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const result = await runFullSync({ scheduled: false });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Falha ao atualizar fontes' },
      { status: 500 },
    );
  }
}
