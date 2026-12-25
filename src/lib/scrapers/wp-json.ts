import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { Brand, CulturalEvent, EventCategory, Region } from '@/types/event';
import {
  fetchWithTimeout,
  inferCategory,
  JSON_HEADERS,
  slugify,
  stripHtml,
} from './types';

export interface WpPostItem {
  id: number;
  date?: string;
  link?: string;
  title?: { rendered?: string };
  excerpt?: { rendered?: string };
  content?: { rendered?: string };
  acf?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface WpScraperConfig {
  sourceId: string;
  endpoint: string;
  venueId: string;
  venueName: string;
  brand: Brand;
  neighborhood: string;
  region: Region;
  defaultCategory: EventCategory;
  defaultPriceInfo?: string;
  baseTags: string[];
  timeoutMs?: number;
  maxDaysPast?: number;
  allowPublishDateFallback?: boolean;
  filterItem?: (item: WpPostItem, title: string, text: string) => boolean;
  extractDateText?: (item: WpPostItem, title: string, text: string) => string;
}

function isRecentEnough(dateISO: string, maxDaysPast = 2): boolean {
  const ts = Date.parse(`${dateISO}T12:00:00Z`);
  if (Number.isNaN(ts)) return false;
  const minTs = Date.now() - maxDaysPast * 24 * 60 * 60 * 1000;
  return ts >= minTs;
}

function getPublishReferenceDate(rawDate: string | undefined, now: Date): Date {
  if (!rawDate) return now;
  const isoDay = rawDate.slice(0, 10);
  const parsedTs = Date.parse(`${isoDay}T12:00:00Z`);
  if (Number.isNaN(parsedTs)) return now;
  return parsedTs <= now.getTime() ? new Date(parsedTs) : now;
}

export async function scrapeWpJson(config: WpScraperConfig): Promise<{
  events: CulturalEvent[];
  checkedCount: number;
}> {
  const response = await fetchWithTimeout(
    config.endpoint,
    JSON_HEADERS,
    config.timeoutMs ?? 12000,
  );
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} em ${config.endpoint}`);
  }

  const data = (await response.json()) as unknown;
  if (!Array.isArray(data)) {
    throw new Error('Resposta WP-JSON inesperada');
  }

  const now = new Date();
  const nowISO = now.toISOString();
  const events: CulturalEvent[] = [];

  for (const rawItem of data as WpPostItem[]) {
    const title = stripHtml(rawItem.title?.rendered ?? '');
    if (!title || title.length < 4 || title.toLowerCase() === 'teste') continue;

    const excerpt = stripHtml(rawItem.excerpt?.rendered ?? '');
    const contentSnippet = stripHtml((rawItem.content?.rendered ?? '').slice(0, 2400));
    const combinedText = `${title} ${excerpt} ${contentSnippet}`.trim();
    const link = rawItem.link ?? '';

    if (config.filterItem && !config.filterItem(rawItem, title, combinedText)) {
      continue;
    }

    const customDateText = config.extractDateText
      ? config.extractDateText(rawItem, title, combinedText)
      : '';

    const acfDate =
      typeof rawItem.acf?.concerto_data === 'string'
        ? rawItem.acf.concerto_data
        : typeof rawItem.acf?.data === 'string'
          ? rawItem.acf.data
          : typeof rawItem.acf?.data_inicio === 'string'
            ? rawItem.acf.data_inicio
            : '';

    // Ancora datas sem ano (ex.: "28 de agosto") na data de publicação do post, evitando projetar posts antigos para o ano seguinte
    const pubRef = getPublishReferenceDate(rawItem.date, now);

    const parsed =
      parseBrazilianDateRange(customDateText, pubRef) ??
      parseBrazilianDateRange(acfDate, pubRef) ??
      parseBrazilianDateRange(title, pubRef) ??
      parseBrazilianDateRange(excerpt, pubRef) ??
      parseBrazilianDateRange(contentSnippet, pubRef) ??
      (config.allowPublishDateFallback && rawItem.date
        ? parseBrazilianDateRange(rawItem.date.slice(0, 10), now)
        : null);

    if (!parsed) continue;
    const checkDate = parsed.endDate ?? parsed.startDate;
    if (!isRecentEnough(checkDate, config.maxDaysPast ?? 2)) continue;

    const category = inferCategory(`${title} ${excerpt}`, config.defaultCategory);
    const rawDesc =
      excerpt && excerpt.length > 20 && !excerpt.includes('<') && !excerpt.includes('ultp-')
        ? excerpt
        : contentSnippet && !contentSnippet.includes('<')
          ? contentSnippet
          : '';
    const description =
      rawDesc.slice(0, 280) || `Programação oficial publicada em ${config.venueName}.`;

    const eventUrl = link && link.startsWith('http') ? link : config.endpoint;

    events.push({
      id: `scraper-${config.sourceId}-${rawItem.id}-${slugify(title).slice(0, 24)}`,
      title: title.slice(0, 140),
      brand: config.brand,
      sponsorshipType: 'fixo',
      category,
      venueId: config.venueId,
      venueName: config.venueName,
      neighborhood: config.neighborhood,
      region: config.region,
      startDate: parsed.startDate,
      ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
      ...(config.defaultPriceInfo ? { priceInfo: config.defaultPriceInfo } : {}),
      description,
      url: eventUrl,
      sponsorshipProofUrl: eventUrl,
      tags: [...config.baseTags, category],
      status: 'confirmado',
      certeza: 'confirmado',
      verifiedAt: nowISO,
      discoverySource: config.venueName,
      discoverySources: [config.venueName],
      sponsorshipEvidence: `Espaço com patrocínio fixo: ${config.venueName} (coletado no site oficial).`,
      confidence: 'alta',
      source: 'scraper',
      scrapedAt: nowISO,
    });
  }

  return { events, checkedCount: data.length };
}
