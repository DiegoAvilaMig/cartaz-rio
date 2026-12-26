import { SEED_EVENTS } from '@/data/seed-events';
import { SEED_VENUES } from '@/data/seed-venues';
import type {
  CatalogSnapshot,
  CulturalEvent,
  SyncMetadata,
  SyncMode,
  SyncRunHistoryEntry,
  SyncRunIssue,
  SyncSourceReport,
} from '@/types/event';
import {
  certaintyRank,
  isPromotion,
  mergeDiscoverySources,
  normalizeEventCertainty,
} from './certainty';
import {
  getLastWednesdayCutoff7amBRT,
  getNextScheduled7amBRT,
  getNextWednesday7amBRT,
  getRioTodayISO,
  getTodayCutoff7amBRT,
  isRioWednesday,
} from './date-parser';
import { runScrapersByMode } from './scrapers';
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
  const nextDaily = getNextScheduled7amBRT(now).toISOString();
  const nextWed = getNextWednesday7amBRT(now).toISOString();
  return {
    lastSyncAt: null,
    lastScheduledSyncAt: null,
    lastDailyCheckAt: null,
    lastWeeklyDeepSyncAt: null,
    nextScheduledSyncAt: nextDaily,
    nextDailyCheckAt: nextDaily,
    nextWeeklyDeepSyncAt: nextWed,
    totalScraped: 0,
    totalChecked: 0,
    newEventsCount: 0,
    promotedCount: 0,
    promotedTitles: [],
    verifiedUpcomingCount: 0,
    flaggedEventsCount: 0,
    sources: [],
    history,
  };
}

function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate(),
  ).padStart(2, '0')}`;
}

export function mergeSourcesReports(
  previous: SyncSourceReport[],
  current: SyncSourceReport[],
  mode: SyncMode,
): SyncSourceReport[] {
  if (mode === 'weekly-deep') {
    return current;
  }
  const byId = new Map<string, SyncSourceReport>();
  for (const prev of previous) {
    byId.set(prev.sourceId, prev);
  }
  for (const cur of current) {
    byId.set(cur.sourceId, cur);
  }
  return Array.from(byId.values());
}

/**
 * Mescla eventos coletados na checagem diária leve com o cache semanal anterior,
 * preservando todos os eventos vigentes descobertos na busca aprofundada de quarta-feira.
 */
export function preserveWeeklyEventsWithDailyUpdates(
  previousEvents: CulturalEvent[],
  freshFixedVenueEvents: CulturalEvent[],
  now: Date = new Date(),
): CulturalEvent[] {
  const minKeepISO = addDaysISO(getRioTodayISO(now), -2);
  const byKey = new Map<string, CulturalEvent>();

  for (const prev of previousEvents) {
    const end = prev.endDate ?? prev.startDate;
    if (end < minKeepISO) continue;
    byKey.set(buildDedupeKey(prev), hydrateCertainty(prev));
  }

  for (const fresh of freshFixedVenueEvents) {
    const hydrated = hydrateCertainty(fresh);
    const matchedKey = findMatchingKey(byKey, hydrated);
    const key = matchedKey ?? buildDedupeKey(hydrated);
    const existing = matchedKey ? byKey.get(matchedKey) : undefined;
    if (existing) {
      const mergedSources = mergeDiscoverySources(
        existing.discoverySources,
        existing.discoverySource,
        hydrated.discoverySources,
        hydrated.discoverySource,
      );
      byKey.set(key, {
        ...existing,
        ...hydrated,
        discoveredAt: existing.discoveredAt ?? hydrated.discoveredAt,
        discoverySources: mergedSources,
        discoverySource: mergedSources[0] ?? hydrated.discoverySource,
        pronac: hydrated.pronac ?? existing.pronac,
        sponsorshipProofUrl: hydrated.sponsorshipProofUrl ?? existing.sponsorshipProofUrl,
      });
    } else {
      byKey.set(key, hydrated);
    }
  }

  return Array.from(byKey.values());
}

export async function runFullSync(options?: {
  scheduled?: boolean;
  executionId?: string;
  mode?: SyncMode;
}): Promise<{ events: CulturalEvent[]; syncMeta: SyncMetadata }> {
  if (inFlightSyncPromise) {
    return inFlightSyncPromise;
  }

  inFlightSyncPromise = (async () => {
    const runStartedAt = Date.now();
    const now = new Date();
    const nowISO = now.toISOString();
    const mode: SyncMode =
      options?.mode ?? (options?.scheduled ? (isRioWednesday(now) ? 'weekly-deep' : 'daily-light') : 'weekly-deep');

    const [previousCache, existingHistory, customEvents] = await Promise.all([
      readSyncCache(),
      readSyncHistory(),
      readCustomEvents(),
    ]);

    // Idempotência para execuções agendadas
    if (
      options?.executionId &&
      previousCache?.meta.lastExecutionId === options.executionId
    ) {
      const nextDaily = getNextScheduled7amBRT(now).toISOString();
      const nextWed = getNextWednesday7amBRT(now).toISOString();
      return {
        events: mergeEvents(SEED_EVENTS, previousCache.events, customEvents, now),
        syncMeta: {
          ...previousCache.meta,
          nextScheduledSyncAt: nextDaily,
          nextDailyCheckAt: nextDaily,
          nextWeeklyDeepSyncAt: nextWed,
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

    const currentCatalogPool = mergeEvents(
      SEED_EVENTS,
      previousCache?.events ?? [],
      customEvents,
      now,
    );

    const {
      scrapedEvents: rawScrapedEvents,
      sources: runSources,
      healthUpdates,
      verifiedUpcomingCount,
      flaggedEventsCount,
    } = await runScrapersByMode(mode, currentCatalogPool);

    const addedCountBySource = new Map<string, number>();
    const promotedCountBySource = new Map<string, number>();
    const promotedTitles: string[] = [];
    const promotedKeys = new Set<string>();
    let newEventsCount = 0;

    const findMatchingSourceId = (ev: CulturalEvent): string | undefined => {
      const matched = runSources.find(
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

    const annotatedFresh: CulturalEvent[] = rawScrapedEvents.map((rawEv) => {
      const ev = hydrateCertainty(rawEv);
      const matchedPrevKey = findMatchingKey(previousScrapedByKey, ev);
      const matchedSeedKey = findMatchingKey(seedByKey, ev);
      const key = matchedSeedKey ?? matchedPrevKey ?? buildDedupeKey(ev);
      const prevScraped = matchedPrevKey ? previousScrapedByKey.get(matchedPrevKey) : undefined;
      const seedMatch = matchedSeedKey ? seedByKey.get(matchedSeedKey) : undefined;
      const alreadyInSeed = Boolean(seedMatch);
      const srcId = findMatchingSourceId(ev);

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

      const healthPatch = healthUpdates.get(ev.id) ?? (seedMatch ? healthUpdates.get(seedMatch.id) : undefined);

      return {
        ...ev,
        ...(healthPatch ?? {}),
        discoveredAt,
        verifiedAt: healthPatch?.verifiedAt ?? ev.verifiedAt ?? nowISO,
        isNewToday: !alreadyInSeed && isNewWithinWindow(discoveredAt, now),
      };
    });

    // No modo daily-light, preserva todos os eventos vigentes da última busca semanal aprofundada
    // e aplica as atualizações de saúde/disponibilidade nos itens verificados!
    const combinedScrapedRaw =
      mode === 'daily-light'
        ? preserveWeeklyEventsWithDailyUpdates(
            previousCache?.events ?? [],
            annotatedFresh,
            now,
          )
        : annotatedFresh;

    const finalScraped: CulturalEvent[] = combinedScrapedRaw.map((ev) => {
      const healthPatch = healthUpdates.get(ev.id);
      if (!healthPatch) return ev;
      return {
        ...ev,
        ...healthPatch,
      };
    });

    const enrichedRunSources = runSources.map((src) => ({
      ...src,
      addedCount: addedCountBySource.get(src.sourceId) ?? 0,
      promotedCount: promotedCountBySource.get(src.sourceId) ?? 0,
    }));

    const mergedSources = mergeSourcesReports(
      previousCache?.meta.sources ?? [],
      enrichedRunSources,
      mode,
    );

    const totalChecked = enrichedRunSources.reduce((acc, s) => acc + (s.checkedCount ?? 0), 0);
    const okSources = enrichedRunSources.filter((s) => s.status === 'ok').length;
    const emptySources = enrichedRunSources.filter((s) => s.status === 'empty').length;
    const blockedSources = enrichedRunSources.filter((s) => s.status === 'blocked').length;
    const errorSources = enrichedRunSources.filter((s) => s.status === 'error').length;

    const issues: SyncRunIssue[] = enrichedRunSources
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
      mode,
      durationMs: Date.now() - runStartedAt,
      totalSources: enrichedRunSources.length,
      okSources,
      emptySources,
      blockedSources,
      errorSources,
      totalChecked,
      totalScraped: finalScraped.length,
      newEventsCount,
      promotedCount: promotedTitles.length,
      promotedTitles,
      verifiedUpcomingCount,
      flaggedEventsCount,
      issues,
    };

    const updatedHistory = await appendSyncHistory(historyEntry);
    const nextDaily = getNextScheduled7amBRT(now).toISOString();
    const nextWed = getNextWednesday7amBRT(now).toISOString();

    const syncMeta: SyncMetadata = {
      lastSyncAt: nowISO,
      lastScheduledSyncAt: options?.scheduled
        ? nowISO
        : (previousCache?.meta.lastScheduledSyncAt ?? null),
      lastMode: mode,
      lastDailyCheckAt: nowISO,
      lastWeeklyDeepSyncAt:
        mode === 'weekly-deep'
          ? nowISO
          : (previousCache?.meta.lastWeeklyDeepSyncAt ?? previousCache?.meta.lastScheduledSyncAt ?? null),
      nextScheduledSyncAt: nextDaily,
      nextDailyCheckAt: nextDaily,
      nextWeeklyDeepSyncAt: nextWed,
      ...(options?.executionId
        ? { lastExecutionId: options.executionId }
        : previousCache?.meta.lastExecutionId
          ? { lastExecutionId: previousCache.meta.lastExecutionId }
          : {}),
      totalScraped: finalScraped.length,
      totalChecked,
      newEventsCount,
      promotedCount: promotedTitles.length,
      promotedTitles,
      verifiedUpcomingCount,
      flaggedEventsCount,
      sources: mergedSources,
      history: updatedHistory.slice(0, 10),
    };

    await writeSyncCache({ events: finalScraped, meta: syncMeta });

    const merged = mergeEvents(SEED_EVENTS, finalScraped, customEvents, now).map((ev) => {
      const patch = healthUpdates.get(ev.id);
      return patch ? { ...ev, ...patch } : ev;
    });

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

export function isWeeklyDeepSyncStale(
  lastWeeklyDeepSyncAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!lastWeeklyDeepSyncAt) return true;
  const lastTs = Date.parse(lastWeeklyDeepSyncAt);
  if (Number.isNaN(lastTs)) return true;
  return lastTs < getLastWednesdayCutoff7amBRT(now).getTime();
}

/**
 * Garante a cadência em 2 níveis mesmo sem cron externo:
 * - Se não houve busca aprofundada desde a última quarta-feira 07:00 BRT -> dispara `weekly-deep`.
 * - Senão, se não houve checagem hoje desde 07:00 BRT -> dispara `daily-light`.
 */
export async function ensureDailyFreshness(options?: {
  waitMs?: number;
}): Promise<boolean> {
  const cache = await readSyncCache();
  const weeklyRef = cache?.meta.lastWeeklyDeepSyncAt ?? cache?.meta.lastScheduledSyncAt ?? null;
  const needWeekly = isWeeklyDeepSyncStale(weeklyRef);
  const needDaily = isSyncStale(cache?.meta.lastDailyCheckAt ?? cache?.meta.lastSyncAt ?? null);

  if (!needWeekly && !needDaily) {
    return false;
  }

  const mode: SyncMode = needWeekly ? 'weekly-deep' : 'daily-light';
  const syncTask = runFullSync({ scheduled: true, mode }).catch(() => null);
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
  const nextDaily = getNextScheduled7amBRT(now).toISOString();
  const nextWed = getNextWednesday7amBRT(now).toISOString();
  const syncMeta: SyncMetadata = cache?.meta
    ? {
        ...cache.meta,
        lastDailyCheckAt: cache.meta.lastDailyCheckAt ?? cache.meta.lastSyncAt,
        lastWeeklyDeepSyncAt:
          cache.meta.lastWeeklyDeepSyncAt ?? cache.meta.lastScheduledSyncAt ?? null,
        nextScheduledSyncAt: nextDaily,
        nextDailyCheckAt: nextDaily,
        nextWeeklyDeepSyncAt: nextWed,
        history: history.slice(0, 10),
      }
    : defaultSyncMeta(now, history.slice(0, 10));

  return {
    events: mergeEvents(SEED_EVENTS, scrapedEvents, customEvents, now),
    venues: SEED_VENUES,
    syncMeta,
  };
}
