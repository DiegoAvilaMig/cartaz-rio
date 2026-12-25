import { NextRequest, NextResponse } from 'next/server';
import { readCustomEvents, writeCustomEvents } from '@/lib/storage';
import { manualEventSchema } from '@/lib/validation';
import type { CulturalEvent } from '@/types/event';

export const dynamic = 'force-dynamic';

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = manualEventSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const current = await readCustomEvents();
    const existing = current.find((e) => e.id === id);
    const nowISO = new Date().toISOString();

    const updated: CulturalEvent = {
      id,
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
        input.sponsorshipEvidence ||
        existing?.sponsorshipEvidence ||
        'Adicionado manualmente pelo usuário com link de referência.',
      tags: input.tags.length > 0 ? input.tags : [input.brand, input.category],
      status: input.status,
      certeza: input.certeza,
      verifiedAt: nowISO,
      discoverySource: 'Cadastro manual',
      discoverySources: ['Cadastro manual'],
      source: 'manual',
      discoveredAt: existing?.discoveredAt ?? nowISO,
    };

    const next = existing
      ? current.map((e) => (e.id === id ? updated : e))
      : [...current, updated];
    const persistedOnServer = await writeCustomEvents(next);

    return NextResponse.json({ event: updated, persistedOnServer });
  } catch {
    return NextResponse.json({ error: 'Não foi possível atualizar o evento' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const current = await readCustomEvents();
    const next = current.filter((e) => e.id !== id);
    const persistedOnServer = await writeCustomEvents(next);
    return NextResponse.json({ deletedId: id, persistedOnServer });
  } catch {
    return NextResponse.json({ error: 'Não foi possível excluir o evento' }, { status: 500 });
  }
}
