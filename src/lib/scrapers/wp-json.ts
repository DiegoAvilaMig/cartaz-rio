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
  filterItem?: (item: WpPostItem, title: string, text: string) => boolean;
  extractDateText?: (item: WpPostItem, title: string, text: string) => string;
}

function isRecentEnough(dateISO: string, maxDaysPast = 35): boolean {
  const ts = Date.parse(`${dateISO}T12:00:00Z`);
  if (Number.isNaN(ts)) return false;
  const minTs = Date.now() - maxDaysPast * 24 * 60 * 60 * 1000;
  return ts >= minTs;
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

    const parsed =
      parseBrazilianDateRange(customDateText, now) ??
      parseBrazilianDateRange(acfDate, now) ??
      parseBrazilianDateRange(title, now) ??
      parseBrazilianDateRange(excerpt, now) ??
      parseBrazilianDateRange(contentSnippet, now) ??
      (rawItem.date ? parseBrazilianDateRange(rawItem.date.slice(0, 10), now) : null);

    if (!parsed) continue;
    const checkDate = parsed.endDate ?? parsed.startDate;
    if (!isRecentEnough(checkDate)) continue;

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
