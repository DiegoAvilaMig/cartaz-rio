import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { readCustomEvents, writeCustomEvents } from '@/lib/storage';
import { manualEventSchema } from '@/lib/validation';
import type { CulturalEvent } from '@/types/event';

export const dynamic = 'force-dynamic';

export async function GET() {
  const events = await readCustomEvents();
  return NextResponse.json({ events });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = manualEventSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const nowISO = new Date().toISOString();
    const newEvent: CulturalEvent = {
      id: `manual-${randomUUID().slice(0, 8)}`,
      title: input.title,
      ...(input.subtitle ? { subtitle: input.subtitle } : {}),
      brand: input.brand,
      sponsorshipType: input.sponsorshipType,
      category: input.category,
      ...(input.venueId ? { venueId: input.venueId } : {}),
      venueName: input.venueName,
      neighborhood: input.neighborhood,
      region: input.region,
      startDate: input.startDate,
      ...(input.endDate ? { endDate: input.endDate } : {}),
      ...(input.timeLabel ? { timeLabel: input.timeLabel } : {}),
      ...(input.priceInfo ? { priceInfo: input.priceInfo } : {}),
      description: input.description,
      url: input.url,
      sponsorshipProofUrl: input.sponsorshipProofUrl || input.url,
      sponsorshipEvidence:
        input.sponsorshipEvidence || 'Adicionado manualmente pelo usuário com link de referência.',
      tags: input.tags.length > 0 ? input.tags : [input.brand, input.category],
      status: input.status,
      certeza: input.certeza,
      verifiedAt: nowISO,
      discoverySource: 'Cadastro manual',
      discoverySources: ['Cadastro manual'],
      source: 'manual',
      discoveredAt: nowISO,
      isNewToday: true,
    };

    const current = await readCustomEvents();
    const next = [...current, newEvent];
    const persistedOnServer = await writeCustomEvents(next);

    return NextResponse.json({ event: newEvent, persistedOnServer }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Não foi possível salvar o evento' }, { status: 500 });
  }
}
