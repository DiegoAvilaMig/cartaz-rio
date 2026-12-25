import { SEED_EVENTS } from '@/data/seed-events';
import { SEED_VENUES } from '@/data/seed-venues';
import type {
  CatalogSnapshot,
  CulturalEvent,
  SyncMetadata,
  SyncRunHistoryEntry,
  SyncRunIssue,
} from '@/types/event';
import {
  certaintyRank,
  isPromotion,
  mergeDiscoverySources,
  normalizeEventCertainty,
} from './certainty';
import { getNextScheduled7amBRT, getTodayCutoff7amBRT } from './date-parser';
import { runAllScrapers } from './scrapers';
import { normalizeText } from './search';
import {
  appendSyncHistory,
  readCustomEvents,
  readSyncCache,
  readSyncHistory,
  writeSyncCache,
} from './storage';

const NEW_EVENT_WINDOW_MS = 48 * 60 * 60 * 1000;

let inFlightSyncPromise: Promise<{ events: CulturalEvent[]; syncMeta: SyncMetadata }> | null = null;

const DEDUPE_STOPWORDS = new Set([
  'para',
  'com',
  'sem',
  'por',
  'das',
  'dos',
  'uma',
  'que',
  'sobre',
  'entre',
  'show',
  'evento',
  'teatro',
  'espetaculo',
  'exposicao',
  'coletiva',
  'recebe',
  'leva',
  'chega',
  'abre',
  'apresenta',
  'gratis',
  'gratuito',
  'gratuita',
  'especial',
  'temporada',
  'banda',
  'obra',
  'obras',
  'rio',
  'janeiro',
  'petrobras',
  'claro',
  'rival',
  'futuros',
  '2025',
  '2026',
  '2027',
  '2028',
]);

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

function extractCanonicalTicketKey(url: string | undefined): string | null {
  if (!url) return null;
  const bileto = url.match(/bileto\.sympla\.com\.br\/event\/(\d+)/i);
  if (bileto) return `bileto:${bileto[1]}`;
  const sympla = url.match(/sympla\.com\.br\/evento\/[^/?#]+\/(\d+)/i);
  if (sympla) return `sympla:${sympla[1]}`;
  const uhuu = url.match(/uhuu\.com\/evento\/([^?#]+)/i);
  if (uhuu) return `uhuu:${uhuu[1].toLowerCase().replace(/\/+$/, '')}`;
  return null;
}

function extractTitleTokens(title: string): string[] {
  return Array.from(
    new Set(
      normalizeText(title)
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(' ')
        .map((t) => t.trim())
        .filter((t) => t.length >= 4 && !DEDUPE_STOPWORDS.has(t)),
    ),
  );
}

function daysBetweenISO(a: string, b: string): number {
  const ta = Date.parse(`${a}T12:00:00Z`);
  const tb = Date.parse(`${b}T12:00:00Z`);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return 9999;
  return Math.abs(ta - tb) / (24 * 60 * 60 * 1000);
}

function datesOverlapOrClose(a: CulturalEvent, b: CulturalEvent, maxGapDays = 7): boolean {
  const aEnd = a.endDate ?? a.startDate;
  const bEnd = b.endDate ?? b.startDate;
  if (a.startDate <= bEnd && b.startDate <= aEnd) return true;
  return daysBetweenISO(a.startDate, b.startDate) <= maxGapDays;
}

function isSameRealWorldEvent(existing: CulturalEvent, incoming: CulturalEvent): boolean {
  if (existing.brand !== incoming.brand) return false;

  // 1) Mesmo ingresso canônico (Bileto / Sympla / Uhuu) em datas próximas
  const ticketA = extractCanonicalTicketKey(existing.url);
  const ticketB = extractCanonicalTicketKey(incoming.url);
  if (ticketA && ticketB && ticketA === ticketB && datesOverlapOrClose(existing, incoming, 4)) {
    return true;
  }

  // 2) Mesmo PRONAC + datas sobrepostas/próximas (ex.: múltiplas matérias sobre CasaBloco 2027)
  if (
    existing.pronac &&
    incoming.pronac &&
    existing.pronac === incoming.pronac &&
    datesOverlapOrClose(existing, incoming, 7)
  ) {
    return true;
  }

  const tokensA = extractTitleTokens(existing.title);
  const tokensB = extractTitleTokens(incoming.title);
  if (tokensA.length === 0 || tokensB.length === 0) return false;

  const setB = new Set(tokensB);
  const shared = tokensA.filter((t) => setB.has(t));
  if (shared.length === 0) return false;

  const minLen = Math.min(tokensA.length, tokensB.length);
  const containmentRatio = shared.length / minLen;

  const isProjecaoMismatch =
    /projecao|projecoes|fachada/.test(normalizeText(existing.title)) !==
    /projecao|projecoes|fachada/.test(normalizeText(incoming.title));
  if (isProjecaoMismatch) return false;

  // 3) Mesmo espaço fixo + datas próximas/sobrepostas + alta sobreposição de título
  //    (ex.: "Jay Vaquer e Banda" vs "Jay Vaquer", "Fala, Ìbejì" vs "Fala, Ìbejì leva música...", "Ressonâncias Poéticas")
  if (
    existing.venueId &&
    incoming.venueId &&
    existing.venueId === incoming.venueId &&
    datesOverlapOrClose(existing, incoming, 10)
  ) {
    if (shared.length >= 2 && containmentRatio >= 0.65) return true;
    if (minLen === 1 && shared.length === 1 && shared[0].length >= 6) return true;
  }

  // 4) Mesmo dia + mesmo bairro/local + >= 2 tokens compartilhados (ex.: 2 matérias do Encontro de Natal em Copacabana em 26/12)
  const sameDay = existing.startDate === incoming.startDate;
  const sameNeighborhood =
    normalizeText(existing.neighborhood) === normalizeText(incoming.neighborhood);
  const sameVenue = normalizeText(existing.venueName) === normalizeText(incoming.venueName);
  if (sameDay && (sameNeighborhood || sameVenue) && shared.length >= 2) {
    return true;
  }

  // 5) Projeção mapeada / evento pontual igual ao seed no mesmo intervalo e com título muito próximo
  if (
    datesOverlapOrClose(existing, incoming, 4) &&
    shared.length >= 1 &&
    /projecao|projecoes/.test(normalizeText(existing.title)) &&
    /projecao|projecoes/.test(normalizeText(incoming.title))
  ) {
    return true;
  }

  return false;
}

function findMatchingKey(byKey: Map<string, CulturalEvent>, incoming: CulturalEvent): string | null {
  const exactKey = buildDedupeKey(incoming);
  if (byKey.has(exactKey)) return exactKey;

  for (const [key, existing] of byKey.entries()) {
    if (isSameRealWorldEvent(existing, incoming)) {
      return key;
    }
  }
  return null;
}

export function isNewWithinWindow(discoveredAt: string | undefined, now: Date = new Date()): boolean {
  if (!discoveredAt) return false;
  const ts = Date.parse(discoveredAt);
  if (Number.isNaN(ts)) return false;
  return now.getTime() - ts <= NEW_EVENT_WINDOW_MS && now.getTime() >= ts - 60_000;
}

function hydrateCertainty(ev: CulturalEvent): CulturalEvent {
  const certeza = normalizeEventCertainty(ev);
  const sources = mergeDiscoverySources(ev.discoverySources, ev.discoverySource);
  return {
    ...ev,
    certeza,
    ...(sources.length > 0 ? { discoverySources: sources, discoverySource: ev.discoverySource ?? sources[0] } : {}),
  };
}

function isDirectTicketUrl(url: string | undefined): boolean {
  if (!url) return false;
  return /(shotgun\.live|sympla\.com\.br|bileto\.sympla\.com\.br|uhuu\.com|eventim\.com\.br|ingresse\.com|ticketmaster\.com\.br)/i.test(
    url,
  );
}

/**
 * Mescla eventos de seed, scraper e cadastro manual, deduplicando por chave primária,
 * URL canônica de bilheteria, PRONAC + datas sobrepostas e sobreposição de espaço/título.
 * Regras:
 * - Manual tem prioridade máxima.
 * - Se um scraper confirmar um evento que estava no seed como "suposicao" ou "provavel",
 *   PROMOVE automaticamente para "confirmado", adotando datas/provas/verificação ao vivo.
 * - Múltiplos scrapers corroborando o mesmo evento acumulam suas `discoverySources` e melhor prova.
 */
export function mergeEvents(
  seedEvents: CulturalEvent[],
  scrapedEvents: CulturalEvent[],
  manualEvents: CulturalEvent[],
  now: Date = new Date(),
): CulturalEvent[] {
  const byKey = new Map<string, CulturalEvent>();

  for (const rawSeed of seedEvents) {
    const ev = hydrateCertainty(rawSeed);
    byKey.set(buildDedupeKey(ev), ev);
  }

  for (const rawScraped of scrapedEvents) {
    const scraped = hydrateCertainty(rawScraped);
    const matchedKey = findMatchingKey(byKey, scraped);
    const key = matchedKey ?? buildDedupeKey(scraped);
    const existing = matchedKey ? byKey.get(matchedKey) : undefined;
    const isNewToday = isNewWithinWindow(scraped.discoveredAt, now);

    if (existing && existing.source === 'seed') {
      const promoted = isPromotion(existing.certeza, scraped.certeza);
      const mergedSources = mergeDiscoverySources(
        existing.discoverySources,
        existing.discoverySource,
        scraped.discoverySources,
        scraped.discoverySource,
      );

      if (promoted) {
        const next: CulturalEvent = {
          ...existing,
          ...scraped,
          id: existing.id,
          title: existing.title,
          certeza: scraped.certeza,
          status: 'confirmado',
          verifiedAt: scraped.verifiedAt ?? scraped.scrapedAt ?? now.toISOString(),
          scrapedAt: scraped.scrapedAt,
          discoveredAt: scraped.discoveredAt,
          discoverySource: mergedSources[0] ?? scraped.discoverySource,
          discoverySources: mergedSources,
          sponsorshipProofUrl: scraped.sponsorshipProofUrl ?? existing.sponsorshipProofUrl ?? scraped.url,
          sponsorshipEvidence: scraped.sponsorshipEvidence ?? existing.sponsorshipEvidence,
          pronac: scraped.pronac ?? existing.pronac,
          isNewToday: false,
        };
        delete next.assumptionBaseYear;
        delete next.assumptionNote;
        byKey.set(key, next);
      } else {
        const bestUrl =
          isDirectTicketUrl(scraped.url) && !isDirectTicketUrl(existing.url)
            ? scraped.url
            : existing.url;
        byKey.set(key, {
          ...existing,
          url: bestUrl,
          scrapedAt: scraped.scrapedAt,
          discoveredAt: scraped.discoveredAt,
          verifiedAt: scraped.verifiedAt ?? existing.verifiedAt,
          discoverySources: mergedSources,
          ...(mergedSources[0] && !existing.discoverySource
            ? { discoverySource: mergedSources[0] }
            : {}),
          ...(scraped.sponsorshipEvidence && !existing.sponsorshipEvidence
            ? { sponsorshipEvidence: scraped.sponsorshipEvidence }
            : {}),
          ...(scraped.sponsorshipProofUrl && !existing.sponsorshipProofUrl
            ? { sponsorshipProofUrl: scraped.sponsorshipProofUrl }
            : {}),
          ...(scraped.pronac && !existing.pronac ? { pronac: scraped.pronac } : {}),
          isNewToday: false,
        });
      }
    } else if (existing && existing.source === 'scraper') {
      const mergedSources = mergeDiscoverySources(
        existing.discoverySources,
        existing.discoverySource,
        scraped.discoverySources,
        scraped.discoverySource,
      );
      const winner =
        certaintyRank(scraped.certeza) > certaintyRank(existing.certeza) ? scraped : existing;
      const other = winner === scraped ? existing : scraped;
      const bestUrl =
        isDirectTicketUrl(winner.url)
          ? winner.url
          : isDirectTicketUrl(other.url)
            ? other.url
            : winner.url;
      // Preserva o intervalo de datas mais completo quando duas fontes cobrem o mesmo festival
      const startDate = winner.startDate <= other.startDate ? winner.startDate : other.startDate;
      const maxEnd = [winner.endDate ?? winner.startDate, other.endDate ?? other.startDate].sort().pop();
      const endDate = maxEnd && maxEnd > startDate ? maxEnd : undefined;

      const mergedSubtitle =
        winner.subtitle ??
        other.subtitle ??
        (other.title !== winner.title ? other.title.slice(0, 140) : undefined);

      byKey.set(key, {
        ...other,
        ...winner,
        ...(mergedSubtitle ? { subtitle: mergedSubtitle } : {}),
        startDate,
        ...(endDate ? { endDate } : {}),
        url: bestUrl,
        discoverySources: mergedSources,
        discoverySource: mergedSources[0] ?? winner.discoverySource,
        sponsorshipProofUrl: winner.sponsorshipProofUrl ?? other.sponsorshipProofUrl,
        pronac: winner.pronac ?? other.pronac,
        isNewToday: Boolean(existing.isNewToday || isNewToday),
      });
    } else if (!existing) {
      byKey.set(key, {
        ...scraped,
        isNewToday,
      });
    }
  }

  for (const rawManual of manualEvents) {
    const manual = hydrateCertainty({
      ...rawManual,
      source: 'manual',
    });
    const matchedKey = findMatchingKey(byKey, manual);
    const key = matchedKey ?? buildDedupeKey(manual);
    byKey.set(key, {
      ...manual,
      source: 'manual',
      verifiedAt: manual.verifiedAt ?? manual.discoveredAt ?? now.toISOString(),
      isNewToday: isNewWithinWindow(manual.discoveredAt, now),
    });
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const cmp = a.startDate.localeCompare(b.startDate);
    if (cmp !== 0) return cmp;
    return a.title.localeCompare(b.title, 'pt-BR');
  });
}

function defaultSyncMeta(now: Date = new Date(), history: SyncRunHistoryEntry[] = []): SyncMetadata {
  return {
    lastSyncAt: null,
    lastScheduledSyncAt: null,
    nextScheduledSyncAt: getNextScheduled7amBRT(now).toISOString(),
    totalScraped: 0,
    totalChecked: 0,
    newEventsCount: 0,
    promotedCount: 0,
    promotedTitles: [],
    sources: [],
    history,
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
    const runStartedAt = Date.now();
    const now = new Date();
    const nowISO = now.toISOString();
    const [previousCache, existingHistory] = await Promise.all([
      readSyncCache(),
      readSyncHistory(),
    ]);

    // Idempotência para execuções agendadas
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
          history: existingHistory.slice(0, 10),
        },
      };
    }

    const seedByKey = new Map<string, CulturalEvent>();
    for (const ev of SEED_EVENTS) {
      seedByKey.set(buildDedupeKey(ev), hydrateCertainty(ev));
    }

    const previousScrapedByKey = new Map<string, CulturalEvent>();
    for (const prev of previousCache?.events ?? []) {
      previousScrapedByKey.set(buildDedupeKey(prev), hydrateCertainty(prev));
    }

    const { scrapedEvents, sources } = await runAllScrapers();

    const addedCountBySource = new Map<string, number>();
    const promotedCountBySource = new Map<string, number>();
    const promotedTitles: string[] = [];
    const promotedKeys = new Set<string>();
    let newEventsCount = 0;

    const findMatchingSourceId = (ev: CulturalEvent): string | undefined => {
      const matched = sources.find(
        (s) =>
          ev.id.startsWith(`scraper-${s.sourceId}-`) ||
          (s.sourceId === 'salic-rouanet' && ev.id.startsWith('scraper-salic-')) ||
          (s.sourceId === 'spc-petrobras' && ev.id.startsWith('scraper-spc2026-')) ||
          (s.sourceId === 'leis-incentivo-rj' && ev.id.startsWith('scraper-secec-')) ||
          (s.sourceId === 'eventim-rj' && ev.id.startsWith('scraper-ticketing-')) ||
          (s.sourceId === 'portais-culturais-rj' && ev.id.startsWith('scraper-portal-')),
      );
      return matched?.sourceId;
    };

    const annotatedScraped: CulturalEvent[] = scrapedEvents.map((rawEv) => {
      const ev = hydrateCertainty(rawEv);
      const matchedPrevKey = findMatchingKey(previousScrapedByKey, ev);
      const matchedSeedKey = findMatchingKey(seedByKey, ev);
      const key = matchedSeedKey ?? matchedPrevKey ?? buildDedupeKey(ev);
      const prevScraped = matchedPrevKey ? previousScrapedByKey.get(matchedPrevKey) : undefined;
      const seedMatch = matchedSeedKey ? seedByKey.get(matchedSeedKey) : undefined;
      const alreadyInSeed = Boolean(seedMatch);
      const srcId = findMatchingSourceId(ev);

      // Verifica se houve promoção de suposição/provável -> confirmado
      const priorCertainty = prevScraped?.certeza ?? seedMatch?.certeza;
      if (
        priorCertainty &&
        isPromotion(priorCertainty, ev.certeza) &&
        ev.certeza === 'confirmado' &&
        !promotedKeys.has(key)
      ) {
        promotedKeys.add(key);
        promotedTitles.push(seedMatch?.title ?? ev.title);
        if (srcId) {
          promotedCountBySource.set(srcId, (promotedCountBySource.get(srcId) ?? 0) + 1);
        }
      }

      let discoveredAt: string;
      if (prevScraped?.discoveredAt) {
        discoveredAt = prevScraped.discoveredAt;
      } else if (alreadyInSeed) {
        discoveredAt = ev.scrapedAt ?? nowISO;
      } else {
        discoveredAt = nowISO;
        newEventsCount += 1;
        if (srcId) {
          addedCountBySource.set(srcId, (addedCountBySource.get(srcId) ?? 0) + 1);
        }
      }

      return {
        ...ev,
        discoveredAt,
        verifiedAt: ev.verifiedAt ?? nowISO,
        isNewToday: !alreadyInSeed && isNewWithinWindow(discoveredAt, now),
      };
    });

    const enrichedSources = sources.map((src) => ({
      ...src,
      addedCount: addedCountBySource.get(src.sourceId) ?? 0,
      promotedCount: promotedCountBySource.get(src.sourceId) ?? 0,
    }));

    const totalChecked = enrichedSources.reduce((acc, s) => acc + (s.checkedCount ?? 0), 0);
    const okSources = enrichedSources.filter((s) => s.status === 'ok').length;
    const emptySources = enrichedSources.filter((s) => s.status === 'empty').length;
    const blockedSources = enrichedSources.filter((s) => s.status === 'blocked').length;
    const errorSources = enrichedSources.filter((s) => s.status === 'error').length;

    const issues: SyncRunIssue[] = enrichedSources
      .filter((s) => s.status === 'blocked' || s.status === 'error')
      .map((s) => ({
        sourceId: s.sourceId,
        sourceName: s.sourceName,
        status: s.status as 'blocked' | 'error',
        reason: s.errorMessage ?? (s.status === 'blocked' ? 'Bloqueado (WAF/Geo)' : 'Falha'),
      }));

    const historyEntry: SyncRunHistoryEntry = {
      runAt: nowISO,
      scheduled: Boolean(options?.scheduled),
      durationMs: Date.now() - runStartedAt,
      totalSources: enrichedSources.length,
      okSources,
      emptySources,
      blockedSources,
      errorSources,
      totalChecked,
      totalScraped: annotatedScraped.length,
      newEventsCount,
      promotedCount: promotedTitles.length,
      promotedTitles,
      issues,
    };

    const updatedHistory = await appendSyncHistory(historyEntry);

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
      totalChecked,
      newEventsCount,
      promotedCount: promotedTitles.length,
      promotedTitles,
      sources: enrichedSources,
      history: updatedHistory.slice(0, 10),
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
  const [cache, customEvents, history] = await Promise.all([
    readSyncCache(),
    readCustomEvents(),
    readSyncHistory(),
  ]);
  const scrapedEvents = cache?.events ?? [];
  const syncMeta: SyncMetadata = cache?.meta
    ? {
        ...cache.meta,
        nextScheduledSyncAt: getNextScheduled7amBRT(now).toISOString(),
        history: history.slice(0, 10),
      }
    : defaultSyncMeta(now, history.slice(0, 10));

  return {
    events: mergeEvents(SEED_EVENTS, scrapedEvents, customEvents, now),
    venues: SEED_VENUES,
    syncMeta,
  };
}
