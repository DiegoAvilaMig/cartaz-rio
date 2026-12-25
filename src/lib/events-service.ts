import { SEED_EVENTS } from '@/data/seed-events';
import { SEED_VENUES } from '@/data/seed-venues';
import type { CatalogSnapshot, CulturalEvent, SyncMetadata } from '@/types/event';
import { getNextScheduled7amBRT, getTodayCutoff7amBRT } from './date-parser';
import { runAllScrapers } from './scrapers';
import { normalizeText } from './search';
import { readCustomEvents, readSyncCache, writeSyncCache } from './storage';

const NEW_EVENT_WINDOW_MS = 48 * 60 * 60 * 1000;

let inFlightSyncPromise: Promise<{ events: CulturalEvent[]; syncMeta: SyncMetadata }> | null = null;

function buildDedupeKey(event: CulturalEvent): string {
  const venueKey = normalizeText(event.venueId || event.venueName).replace(/[^a-z0-9]/g, '');
  const titleKey = normalizeText(event.title)
    .replace(/[^a-z0-9\s]/g, '')
    .split(' ')
    .filter((w) => w.length > 2)
    .slice(0, 5)
    .join('');
  const monthKey = event.startDate.slice(0, 7);
  return `${venueKey}|${titleKey}|${monthKey}`;
}

export function isNewWithinWindow(discoveredAt: string | undefined, now: Date = new Date()): boolean {
  if (!discoveredAt) return false;
  const ts = Date.parse(discoveredAt);
  if (Number.isNaN(ts)) return false;
  return now.getTime() - ts <= NEW_EVENT_WINDOW_MS && now.getTime() >= ts - 60_000;
}

/**
 * Mescla eventos de seed, scraper e cadastro manual, deduplicando por (espaço, título normalizado, mês).
 * Prioridade: manual > scraper enriquecido com metadados de seed > seed.
 */
export function mergeEvents(
  seedEvents: CulturalEvent[],
  scrapedEvents: CulturalEvent[],
  manualEvents: CulturalEvent[],
  now: Date = new Date(),
): CulturalEvent[] {
  const byKey = new Map<string, CulturalEvent>();

  for (const ev of seedEvents) {
    byKey.set(buildDedupeKey(ev), { ...ev });
  }

  for (const scraped of scrapedEvents) {
    const key = buildDedupeKey(scraped);
    const existing = byKey.get(key);
    const isNewToday = isNewWithinWindow(scraped.discoveredAt, now);

    if (existing && existing.source === 'seed') {
      byKey.set(key, {
        ...existing,
        // Mantém os metadados curados mais limpos e anexa evidências/timestamps do scraper
        scrapedAt: scraped.scrapedAt,
        discoveredAt: scraped.discoveredAt,
        ...(scraped.discoverySource && !existing.discoverySource
          ? { discoverySource: scraped.discoverySource }
          : {}),
        ...(scraped.sponsorshipEvidence && !existing.sponsorshipEvidence
          ? { sponsorshipEvidence: scraped.sponsorshipEvidence }
          : {}),
        ...(scraped.pronac && !existing.pronac ? { pronac: scraped.pronac } : {}),
        isNewToday: false,
      });
    } else if (!existing) {
      byKey.set(key, {
        ...scraped,
        isNewToday,
      });
    }
  }

  for (const manual of manualEvents) {
    const key = buildDedupeKey(manual);
    byKey.set(key, {
      ...manual,
      source: 'manual',
      isNewToday: isNewWithinWindow(manual.discoveredAt, now),
    });
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const cmp = a.startDate.localeCompare(b.startDate);
    if (cmp !== 0) return cmp;
    return a.title.localeCompare(b.title, 'pt-BR');
  });
}

function defaultSyncMeta(now: Date = new Date()): SyncMetadata {
  return {
    lastSyncAt: null,
    lastScheduledSyncAt: null,
    nextScheduledSyncAt: getNextScheduled7amBRT(now).toISOString(),
    totalScraped: 0,
    newEventsCount: 0,
    sources: [],
  };
}

export async function runFullSync(options?: {
  scheduled?: boolean;
  executionId?: string;
}): Promise<{ events: CulturalEvent[]; syncMeta: SyncMetadata }> {
  if (inFlightSyncPromise) {
    return inFlightSyncPromise;
  }

  inFlightSyncPromise = (async () => {
    const now = new Date();
    const nowISO = now.toISOString();
    const previousCache = await readSyncCache();

    // Idempotência para execuções do Vercel Schedules
    if (
      options?.executionId &&
      previousCache?.meta.lastExecutionId === options.executionId
    ) {
      const customEvents = await readCustomEvents();
      return {
        events: mergeEvents(SEED_EVENTS, previousCache.events, customEvents, now),
        syncMeta: {
          ...previousCache.meta,
          nextScheduledSyncAt: getNextScheduled7amBRT(now).toISOString(),
        },
      };
    }

    const previousSeedKeys = new Set(SEED_EVENTS.map((e) => buildDedupeKey(e)));
    const previousScrapedByKey = new Map<string, CulturalEvent>();
    for (const prev of previousCache?.events ?? []) {
      previousScrapedByKey.set(buildDedupeKey(prev), prev);
    }

    const { scrapedEvents, sources } = await runAllScrapers();

    const addedCountBySource = new Map<string, number>();
    let newEventsCount = 0;

    const annotatedScraped: CulturalEvent[] = scrapedEvents.map((ev) => {
      const key = buildDedupeKey(ev);
      const prev = previousScrapedByKey.get(key);
      const alreadyInSeed = previousSeedKeys.has(key);

      let discoveredAt: string;
      if (prev?.discoveredAt) {
        discoveredAt = prev.discoveredAt;
      } else if (alreadyInSeed) {
        discoveredAt = ev.scrapedAt ?? nowISO;
      } else {
        discoveredAt = nowISO;
        newEventsCount += 1;
        const matchedSource = sources.find(
          (s) =>
            ev.id.startsWith(`scraper-${s.sourceId}-`) ||
            (s.sourceId === 'salic-rouanet' && ev.id.startsWith('scraper-salic-')) ||
            (s.sourceId === 'portais-culturais-rj' && ev.id.startsWith('scraper-portal-')),
        );
        if (matchedSource) {
          addedCountBySource.set(
            matchedSource.sourceId,
            (addedCountBySource.get(matchedSource.sourceId) ?? 0) + 1,
          );
        }
      }

      return {
        ...ev,
        discoveredAt,
        isNewToday: !alreadyInSeed && isNewWithinWindow(discoveredAt, now),
      };
    });

    const enrichedSources = sources.map((src) => ({
      ...src,
      addedCount: addedCountBySource.get(src.sourceId) ?? 0,
    }));

    const syncMeta: SyncMetadata = {
      lastSyncAt: nowISO,
      lastScheduledSyncAt: options?.scheduled
        ? nowISO
        : (previousCache?.meta.lastScheduledSyncAt ?? null),
      nextScheduledSyncAt: getNextScheduled7amBRT(now).toISOString(),
      ...(options?.executionId
        ? { lastExecutionId: options.executionId }
        : previousCache?.meta.lastExecutionId
          ? { lastExecutionId: previousCache.meta.lastExecutionId }
          : {}),
      totalScraped: annotatedScraped.length,
      newEventsCount,
      sources: enrichedSources,
    };

    await writeSyncCache({ events: annotatedScraped, meta: syncMeta });

    const customEvents = await readCustomEvents();
    const merged = mergeEvents(SEED_EVENTS, annotatedScraped, customEvents, now);
    return { events: merged, syncMeta };
  })();

  try {
    return await inFlightSyncPromise;
  } finally {
    inFlightSyncPromise = null;
  }
}

export function isSyncStale(lastSyncAt: string | null, now: Date = new Date()): boolean {
  if (!lastSyncAt) return true;
  const lastTs = Date.parse(lastSyncAt);
  if (Number.isNaN(lastTs)) return true;
  return lastTs < getTodayCutoff7amBRT(now).getTime();
}

/**
 * Garante que a agenda esteja atualizada após o corte diário das 07:00 America/Sao_Paulo.
 * Se já passou das 07:00 BRT e ainda não houve sync hoje, dispara coleta coalescida.
 */
export async function ensureDailyFreshness(options?: {
  waitMs?: number;
}): Promise<boolean> {
  const cache = await readSyncCache();
  if (!isSyncStale(cache?.meta.lastSyncAt ?? null)) {
    return false;
  }

  const syncTask = runFullSync({ scheduled: true }).catch(() => null);
  const waitMs = options?.waitMs ?? 0;
  if (waitMs > 0) {
    await Promise.race([
      syncTask,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), waitMs)),
    ]);
  }
  return true;
}

export async function getCatalogSnapshot(): Promise<CatalogSnapshot> {
  const now = new Date();
  const [cache, customEvents] = await Promise.all([readSyncCache(), readCustomEvents()]);
  const scrapedEvents = cache?.events ?? [];
  const syncMeta: SyncMetadata = cache?.meta
    ? {
        ...cache.meta,
        nextScheduledSyncAt: getNextScheduled7amBRT(now).toISOString(),
      }
    : defaultSyncMeta(now);

  return {
    events: mergeEvents(SEED_EVENTS, scrapedEvents, customEvents, now),
    venues: SEED_VENUES,
    syncMeta,
  };
}
