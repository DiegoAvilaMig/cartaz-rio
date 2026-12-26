import { describe, expect, it } from 'vitest';
import type { CulturalEvent } from '@/types/event';
import {
  isSyncStale,
  isWeeklyDeepSyncStale,
  mergeEvents,
  mergeSourcesReports,
  preserveWeeklyEventsWithDailyUpdates,
} from './events-service';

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
  certeza: 'confirmado',
  verifiedAt: '2026-12-25T15:00:00.000Z',
  sponsorshipProofUrl: 'https://example.com',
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

  it('promotes a seed suposicao to confirmado when scraper confirms current edition', () => {
    const now = new Date('2026-12-25T15:00:00Z');
    const seed = [
      baseEvent({
        id: 'seed-claro-verao',
        title: 'Claro Verão Rio',
        venueId: undefined,
        venueName: 'Ipanema',
        status: 'temporada-anual',
        certeza: 'suposicao',
        assumptionBaseYear: 2025,
        assumptionNote: 'Estimado pela edição 2025',
        source: 'seed',
      }),
    ];
    const scraped = [
      baseEvent({
        id: 'scraper-claro-verao',
        title: 'Claro Verão Rio',
        venueId: undefined,
        venueName: 'Ipanema',
        status: 'confirmado',
        certeza: 'confirmado',
        verifiedAt: now.toISOString(),
        sponsorshipProofUrl: 'https://claro.com.br/claro-verao-2027',
        discoverySource: 'Sopa Cultural',
        discoverySources: ['Sopa Cultural'],
        source: 'scraper',
      }),
    ];

    const merged = mergeEvents(seed, scraped, [], now);
    expect(merged).toHaveLength(1);
    expect(merged[0].certeza).toBe('confirmado');
    expect(merged[0].assumptionBaseYear).toBeUndefined();
    expect(merged[0].sponsorshipProofUrl).toBe('https://claro.com.br/claro-verao-2027');
  });

  it('deduplicates seed and scraped events sharing canonical Bileto ticketing URL even with wording differences', () => {
    const now = new Date('2026-12-25T15:00:00Z');
    const seed = [
      baseEvent({
        id: 'seed-rival-jay',
        title: 'Jay Vaquer e Banda',
        startDate: '2026-12-26',
        url: 'https://bileto.sympla.com.br/event/125961',
        source: 'seed',
      }),
    ];
    const scraped = [
      baseEvent({
        id: 'scraper-rival-jay',
        title: 'Jay Vaquer',
        startDate: '2026-12-26',
        url: 'https://bileto.sympla.com.br/event/125961',
        source: 'scraper',
      }),
    ];

    const merged = mergeEvents(seed, scraped, [], now);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('seed-rival-jay');
  });

  it('deduplicates multiple portal articles for the same PRONAC and keeps the direct ticket URL', () => {
    const now = new Date('2026-12-25T15:00:00Z');
    const scraped = [
      baseEvent({
        id: 'scraper-portal-abih',
        title: 'BaianaSystem estreia show de carnaval na CasaBloco 2027, no Jockey Club',
        venueId: undefined,
        venueName: 'Jockey Club Brasileiro',
        neighborhood: 'Gávea',
        startDate: '2027-01-14',
        endDate: '2027-01-16',
        url: 'https://abihrj.com.br/noticias/casabloco',
        pronac: '256201',
        discoverySource: 'ABIH-RJ',
        discoverySources: ['ABIH-RJ'],
        source: 'scraper',
      }),
      baseEvent({
        id: 'scraper-portal-sopa',
        title: 'CasaBloco 2027 divulga programação completa no Jockey Club',
        venueId: undefined,
        venueName: 'Jockey Club Brasileiro',
        neighborhood: 'Gávea',
        startDate: '2027-01-14',
        endDate: '2027-01-16',
        url: 'https://shotgun.live/pt-br/festivals/casa-bloco-samba-pra-ti',
        pronac: '256201',
        discoverySource: 'Sopa Cultural',
        discoverySources: ['Sopa Cultural'],
        source: 'scraper',
      }),
    ];

    const merged = mergeEvents([], scraped, [], now);
    expect(merged).toHaveLength(1);
    expect(merged[0].url).toBe('https://shotgun.live/pt-br/festivals/casa-bloco-samba-pra-ti');
    expect(merged[0].discoverySources).toContain('ABIH-RJ');
    expect(merged[0].discoverySources).toContain('Sopa Cultural');
  });

  it('does not collapse distinct ballet and facade projection events at Theatro Municipal', () => {
    const now = new Date('2026-12-25T15:00:00Z');
    const seed = [
      baseEvent({
        id: 'seed-ballet',
        title: 'O Quebra-Nozes',
        venueId: 'theatro-municipal',
        venueName: 'Theatro Municipal do Rio de Janeiro',
        startDate: '2026-12-25',
        endDate: '2026-12-27',
        source: 'seed',
      }),
    ];
    const scraped = [
      baseEvent({
        id: 'scraper-projecao',
        title: 'Projeção de O Quebra-Nozes volta a iluminar a fachada do Theatro Municipal',
        venueId: 'theatro-municipal',
        venueName: 'Theatro Municipal do Rio de Janeiro',
        startDate: '2026-12-25',
        endDate: '2026-12-27',
        source: 'scraper',
      }),
    ];

    const merged = mergeEvents(seed, scraped, [], now);
    expect(merged).toHaveLength(2);
  });
});

describe('isSyncStale', () => {
  it('detects stale sync before 07:00 BRT cutoff', () => {
    const now = new Date('2026-12-25T15:00:00Z'); // 12:00 BRT
    expect(isSyncStale('2026-12-25T09:30:00.000Z', now)).toBe(true); // 06:30 BRT
    expect(isSyncStale('2026-12-25T10:05:00.000Z', now)).toBe(false); // 07:05 BRT
    expect(isSyncStale(null, now)).toBe(true);
  });

  it('detects stale weekly deep sync relative to last Wednesday 07:00 BRT', () => {
    const sat = new Date('2026-12-26T15:00:00Z');
    expect(isWeeklyDeepSyncStale('2026-12-23T10:05:00.000Z', sat)).toBe(false); // Wed 07:05 BRT
    expect(isWeeklyDeepSyncStale('2026-12-23T09:30:00.000Z', sat)).toBe(true); // Wed 06:30 BRT
    expect(isWeeklyDeepSyncStale(null, sat)).toBe(true);
  });
});

describe('2-tier daily-light cache preservation', () => {
  it('preserves active weekly deep discovery events during daily-light updates', () => {
    const now = new Date('2026-12-26T10:05:00Z');
    const previousWeekly = [
      baseEvent({
        id: 'scraper-portal-abih-rj-104023',
        title: 'CasaBloco 2027 no Jockey Club',
        venueId: undefined,
        venueName: 'Jockey Club Brasileiro',
        neighborhood: 'Gávea',
        startDate: '2027-01-14',
        endDate: '2027-01-16',
        pronac: '256201',
        source: 'scraper',
        discoverySource: 'ABIH-RJ',
      }),
      baseEvent({
        id: 'scraper-expired',
        title: 'Show Antigo',
        startDate: '2026-12-10',
        source: 'scraper',
      }),
    ];
    const freshFixed = [
      baseEvent({
        id: 'scraper-rival-new',
        title: 'Novo Show no Rival',
        venueId: 'teatro-rival',
        startDate: '2027-01-20',
        source: 'scraper',
      }),
    ];

    const kept = preserveWeeklyEventsWithDailyUpdates(previousWeekly, freshFixed, now);
    expect(kept.some((e) => e.id === 'scraper-portal-abih-rj-104023')).toBe(true);
    expect(kept.some((e) => e.id === 'scraper-rival-new')).toBe(true);
    expect(kept.some((e) => e.id === 'scraper-expired')).toBe(false);
  });

  it('merges source reports without erasing weekly deep sources on daily-light runs', () => {
    const prev = [
      {
        sourceId: 'salic-rouanet',
        sourceName: 'Lei Rouanet',
        brand: 'ambas' as const,
        group: 'leis-incentivo' as const,
        status: 'ok' as const,
        foundCount: 5,
        addedCount: 2,
        durationMs: 1200,
      },
      {
        sourceId: 'teatro-rival',
        sourceName: 'Teatro Rival',
        brand: 'petrobras' as const,
        group: 'espacos-fixos' as const,
        status: 'ok' as const,
        foundCount: 10,
        addedCount: 0,
        durationMs: 500,
      },
    ];
    const cur = [
      {
        sourceId: 'teatro-rival',
        sourceName: 'Teatro Rival',
        brand: 'petrobras' as const,
        group: 'espacos-fixos' as const,
        status: 'ok' as const,
        foundCount: 22,
        addedCount: 12,
        durationMs: 450,
      },
    ];

    const merged = mergeSourcesReports(prev, cur, 'daily-light');
    expect(merged).toHaveLength(2);
    expect(merged.find((s) => s.sourceId === 'salic-rouanet')?.foundCount).toBe(5);
    expect(merged.find((s) => s.sourceId === 'teatro-rival')?.foundCount).toBe(22);
  });
});
