import type { CulturalEvent } from '@/types/event';
import { certaintyRank, normalizeEventCertainty } from './certainty';
import { getRioTodayISO } from './date-parser';

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export type CertaintyFilterMode = 'all' | 'only-confirmed' | 'include-assumptions';

export interface SearchFilters {
  query: string;
  brand: 'all' | 'claro' | 'petrobras';
  sponsorshipType: 'all' | 'fixo' | 'pontual';
  certainty: CertaintyFilterMode;
  category:
    | 'all'
    | 'show'
    | 'teatro'
    | 'festival'
    | 'musica-classica'
    | 'exposicao-cinema'
    | 'esporte-tech';
  period: 'all' | 'this-week' | 'this-month' | 'next-90-days';
  region: 'all' | 'centro-lapa' | 'zona-sul' | 'barra-oeste';
  venueId: string;
  onlyFavorites: boolean;
  sort: 'date' | 'title' | 'venue';
}

export const DEFAULT_FILTERS: SearchFilters = {
  query: '',
  brand: 'all',
  sponsorshipType: 'all',
  certainty: 'include-assumptions',
  category: 'all',
  period: 'all',
  region: 'all',
  venueId: '',
  onlyFavorites: false,
  sort: 'date',
};

function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate(),
  ).padStart(2, '0')}`;
}

function eventOverlapsWindow(event: CulturalEvent, windowStart: string, windowEnd: string): boolean {
  const eventEnd = event.endDate ?? event.startDate;
  return event.startDate <= windowEnd && eventEnd >= windowStart;
}

function scoreEvent(event: CulturalEvent, terms: string[]): number {
  if (terms.length === 0) return 0;

  const title = normalizeText(event.title);
  const subtitle = normalizeText(event.subtitle ?? '');
  const venue = normalizeText(event.venueName);
  const neighborhood = normalizeText(event.neighborhood);
  const tags = normalizeText(
    [
      ...event.tags,
      ...(event.discoverySources ?? []),
      event.discoverySource ?? '',
      event.sponsorshipEvidence ?? '',
      event.pronac ?? '',
      event.certeza ?? '',
    ].join(' '),
  );
  const description = normalizeText(event.description);

  let total = 0;
  for (const term of terms) {
    let matched = false;
    if (title.includes(term)) {
      total += 5;
      if (title.startsWith(term)) total += 2;
      matched = true;
    }
    if (venue.includes(term)) {
      total += 4;
      matched = true;
    }
    if (subtitle.includes(term)) {
      total += 3;
      matched = true;
    }
    if (neighborhood.includes(term)) {
      total += 3;
      matched = true;
    }
    if (tags.includes(term)) {
      total += 3;
      matched = true;
    }
    if (description.includes(term)) {
      total += 1;
      matched = true;
    }
    if (!matched) return -1;
  }
  return total;
}

export function filterAndSortEvents(
  events: CulturalEvent[],
  filters: SearchFilters,
  favorites: Set<string>,
  referenceDate: Date = new Date(),
): CulturalEvent[] {
  const todayISO = getRioTodayISO(referenceDate);
  const terms = normalizeText(filters.query)
    .split(' ')
    .filter((t) => t.length > 0);

  const weekEnd = addDaysISO(todayISO, 7);
  const monthPrefix = todayISO.slice(0, 7);
  const monthEnd = `${monthPrefix}-31`;
  const ninetyDaysEnd = addDaysISO(todayISO, 90);

  const scored: Array<{ event: CulturalEvent; score: number }> = [];

  for (const event of events) {
    const certeza = normalizeEventCertainty(event);
    if (filters.brand !== 'all' && event.brand !== filters.brand) continue;
    if (filters.sponsorshipType !== 'all' && event.sponsorshipType !== filters.sponsorshipType) continue;

    // Filtro de certeza:
    // - 'only-confirmed': apenas certeza === 'confirmado'
    // - 'all': confirmados + prováveis (exclui suposições por padrão? NÃO: 'all' = confirmados + prováveis, 'include-assumptions' = todos incluindo suposições!)
    if (filters.certainty === 'only-confirmed' && certeza !== 'confirmado') continue;
    if (filters.certainty === 'all' && certeza === 'suposicao') continue;

    if (filters.category !== 'all' && event.category !== filters.category) continue;
    if (filters.region !== 'all' && event.region !== filters.region) continue;
    if (filters.venueId && event.venueId !== filters.venueId) continue;
    if (filters.onlyFavorites && !favorites.has(event.id)) continue;

    if (filters.period === 'this-week') {
      if (!eventOverlapsWindow(event, todayISO, weekEnd)) continue;
    } else if (filters.period === 'this-month') {
      if (!eventOverlapsWindow(event, `${monthPrefix}-01`, monthEnd)) continue;
    } else if (filters.period === 'next-90-days') {
      if (!eventOverlapsWindow(event, todayISO, ninetyDaysEnd)) continue;
    }

    const score = scoreEvent(event, terms);
    if (score < 0) continue;

    scored.push({ event, score });
  }

  scored.sort((a, b) => {
    if (filters.sort === 'title') {
      return a.event.title.localeCompare(b.event.title, 'pt-BR');
    }
    if (filters.sort === 'venue') {
      const venueCmp = a.event.venueName.localeCompare(b.event.venueName, 'pt-BR');
      if (venueCmp !== 0) return venueCmp;
      return a.event.startDate.localeCompare(b.event.startDate);
    }
    if (terms.length > 0 && b.score !== a.score) {
      return b.score - a.score;
    }
    const dateCmp = a.event.startDate.localeCompare(b.event.startDate);
    if (dateCmp !== 0) return dateCmp;
    // Na mesma data, eventos Confirmados aparecem antes de Prováveis e Suposições
    const certCmp =
      certaintyRank(normalizeEventCertainty(b.event)) -
      certaintyRank(normalizeEventCertainty(a.event));
    if (certCmp !== 0) return certCmp;
    return a.event.title.localeCompare(b.event.title, 'pt-BR');
  });

  return scored.map((entry) => entry.event);
}

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export interface EventGroup {
  key: string;
  label: string;
  events: CulturalEvent[];
}

export function groupEventsByPeriod(
  events: CulturalEvent[],
  referenceDate: Date = new Date(),
): EventGroup[] {
  const todayISO = getRioTodayISO(referenceDate);
  const weekEnd = addDaysISO(todayISO, 7);

  const groupsMap = new Map<string, EventGroup>();

  for (const event of events) {
    const endDate = event.endDate ?? event.startDate;
    let key: string;
    let label: string;

    if (endDate < todayISO) {
      key = '9-anteriores';
      label = 'Encerrados recentemente';
    } else if (event.startDate <= weekEnd && endDate >= todayISO) {
      key = '1-esta-semana';
      label = 'Esta semana';
    } else {
      const [yearStr, monthStr] = event.startDate.split('-');
      const monthIdx = Number(monthStr) - 1;
      key = `2-${yearStr}-${monthStr}`;
      label = `${MONTH_NAMES[monthIdx] ?? monthStr} ${yearStr}`;
    }

    const existing = groupsMap.get(key);
    if (existing) {
      existing.events.push(event);
    } else {
      groupsMap.set(key, { key, label, events: [event] });
    }
  }

  return Array.from(groupsMap.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export function countActiveFilters(filters: SearchFilters): number {
  let count = 0;
  if (filters.query.trim()) count += 1;
  if (filters.brand !== 'all') count += 1;
  if (filters.sponsorshipType !== 'all') count += 1;
  if (filters.certainty !== DEFAULT_FILTERS.certainty) count += 1;
  if (filters.category !== 'all') count += 1;
  if (filters.period !== 'all') count += 1;
  if (filters.region !== 'all') count += 1;
  if (filters.venueId) count += 1;
  if (filters.onlyFavorites) count += 1;
  return count;
}
