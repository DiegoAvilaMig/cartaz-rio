import { describe, expect, it } from 'vitest';
import type { CulturalEvent } from '@/types/event';
import { isSyncStale, mergeEvents } from './events-service';

const baseEvent = (overrides: Partial<CulturalEvent>): CulturalEvent => ({
  id: 'id-1',
  title: 'Show Exemplo',
  brand: 'petrobras',
  sponsorshipType: 'fixo',
  category: 'show',
  venueId: 'teatro-rival',
  venueName: 'Teatro Rival Petrobras',
  neighborhood: 'Centro',
  region: 'centro-lapa',
  startDate: '2027-01-10',
  description: 'Descrição teste',
  url: 'https://example.com',
  tags: ['petrobras'],
  status: 'confirmado',
  source: 'seed',
  ...overrides,
});

describe('mergeEvents', () => {
  it('deduplicates scraper items matching seed items by venue, title and month', () => {
    const now = new Date('2026-12-25T15:00:00Z');
    const seed = [baseEvent({ id: 'seed-1', source: 'seed' })];
    const scraped = [
      baseEvent({
        id: 'scraper-1',
        source: 'scraper',
        scrapedAt: now.toISOString(),
        discoveredAt: now.toISOString(),
      }),
    ];

    const merged = mergeEvents(seed, scraped, [], now);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('seed-1');
    expect(merged[0].scrapedAt).toBe(now.toISOString());
  });

  it('adds new scraped events and flags them as new today', () => {
    const now = new Date('2026-12-25T15:00:00Z');
    const scraped = [
      baseEvent({
        id: 'scraper-new',
        title: 'Novo Concerto Especial',
        source: 'scraper',
        discoveredAt: '2026-12-25T10:05:00.000Z',
      }),
    ];

    const merged = mergeEvents([], scraped, [], now);
    expect(merged).toHaveLength(1);
    expect(merged[0].isNewToday).toBe(true);
  });

  it('lets manual events override seed/scraped duplicates', () => {
    const now = new Date('2026-12-25T15:00:00Z');
    const seed = [baseEvent({ id: 'seed-1', priceInfo: 'Antigo', source: 'seed' })];
    const manual = [baseEvent({ id: 'manual-1', priceInfo: 'Gratuito', source: 'manual' })];

    const merged = mergeEvents(seed, [], manual, now);
    expect(merged).toHaveLength(1);
    expect(merged[0].source).toBe('manual');
    expect(merged[0].priceInfo).toBe('Gratuito');
  });
});

describe('isSyncStale', () => {
  it('detects stale sync before 07:00 BRT cutoff', () => {
    const now = new Date('2026-12-25T15:00:00Z'); // 12:00 BRT
    expect(isSyncStale('2026-12-25T09:30:00.000Z', now)).toBe(true); // 06:30 BRT
    expect(isSyncStale('2026-12-25T10:05:00.000Z', now)).toBe(false); // 07:05 BRT
    expect(isSyncStale(null, now)).toBe(true);
  });
});
