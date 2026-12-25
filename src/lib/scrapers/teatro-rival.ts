import * as cheerio from 'cheerio';
import { formatISODate, parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import {
  BROWSER_HEADERS,
  buildReport,
  detectWafBlock,
  fetchWithTimeout,
  inferCategory,
  slugify,
  type ScraperAdapter,
} from './types';
import { scrapeWpJson } from './wp-json';

function parseDateFromRivalFilename(src: string): { startDate: string; endDate?: string } | null {
  // Padrão usado nos pôsteres do Rival: pos-12-26-26-Jay-Vaquer, pos-1-4-e-11-27-Yuri-Marcal, 1-10-27-Feijoada
  const rangeMatch = src.match(/(?:^|\/|pos-)(\d{1,2})-(\d{1,2})-e-(\d{1,2})-(\d{2})-/i);
  if (rangeMatch) {
    const mon = Number(rangeMatch[1]);
    const d1 = Number(rangeMatch[2]);
    const d2 = Number(rangeMatch[3]);
    const yr = 2000 + Number(rangeMatch[4]);
    const startDate = formatISODate(yr, mon, d1);
    const endDate = formatISODate(yr, mon, d2);
    if (startDate) return endDate && endDate > startDate ? { startDate, endDate } : { startDate };
  }
  const singleMatch = src.match(/(?:^|\/|pos-)(\d{1,2})-(\d{1,2})-(\d{2})-/i);
  if (singleMatch) {
    const mon = Number(singleMatch[1]);
    const day = Number(singleMatch[2]);
    const yr = 2000 + Number(singleMatch[3]);
    const startDate = formatISODate(yr, mon, day);
    if (startDate) return { startDate };
  }
  return null;
}

async function scrapeRivalBiletoCards(): Promise<{
  events: CulturalEvent[];
  checkedCount: number;
  httpStatus: number;
  blockedReason?: string;
}> {
  const response = await fetchWithTimeout(
    'https://teatrorivalpetrobras.com.br/',
    BROWSER_HEADERS,
    12000,
  );
  const html = await response.text();
  if (!response.ok) {
    return {
      events: [],
      checkedCount: 0,
      httpStatus: response.status,
      blockedReason: detectWafBlock(response.status, html) ?? `HTTP ${response.status}`,
    };
  }

  const $ = cheerio.load(html);
  const now = new Date();
  const nowISO = now.toISOString();
  const minDateISO = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const events: CulturalEvent[] = [];
  const seen = new Set<string>();

  const biletoAnchors = $('a[href*="bileto.sympla.com.br/event/"]');
  let checkedCount = 0;

  biletoAnchors.each((_, el) => {
    checkedCount += 1;
    const href = ($(el).attr('href') ?? '').split('?')[0];
    if (!href) return;

    const card = $(el).closest('.e-con.e-parent');
    const container = card.length ? card : $(el).closest('.e-con').parent();

    const heading = container
      .find('h1, h2, h3, h4, .elementor-heading-title')
      .first()
      .text()
      .replace(/\s+/g, ' ')
      .trim();
    if (!heading || heading.length < 3 || /^(ingressos|programação|agenda)$/i.test(heading)) return;

    const fullText = container.text().replace(/\s+/g, ' ').replace(/^INGRESSOS\s*/i, '').trim();
    const imgSrc = container.find('img').first().attr('src') ?? '';

    const parsed =
      parseBrazilianDateRange(fullText, now) ?? parseDateFromRivalFilename(imgSrc);
    if (!parsed) return;
    if ((parsed.endDate ?? parsed.startDate) < minDateISO) return;

    const key = `${slugify(heading).slice(0, 32)}-${parsed.startDate}`;
    if (seen.has(key)) return;
    seen.add(key);

    const cleanDesc = fullText
      .replace(heading, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 280);

    events.push({
      id: `scraper-teatro-rival-bileto-${key}`,
      title: heading.slice(0, 140),
      brand: 'petrobras',
      sponsorshipType: 'fixo',
      category: inferCategory(`${heading} ${cleanDesc}`, 'show'),
      venueId: 'teatro-rival',
      venueName: 'Teatro Rival Petrobras',
      neighborhood: 'Centro (Cinelândia)',
      region: 'centro-lapa',
      startDate: parsed.startDate,
      ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
      priceInfo: 'Ingressos via Sympla Bileto',
      description:
        cleanDesc || 'Show confirmado na programação oficial do Teatro Rival Petrobras.',
      url: href,
      sponsorshipProofUrl: 'https://teatrorivalpetrobras.com.br/',
      tags: ['petrobras', 'rival', 'cinelândia', 'bileto'],
      status: 'confirmado',
      certeza: 'confirmado',
      verifiedAt: nowISO,
      discoverySource: 'Teatro Rival Petrobras (Bileto)',
      discoverySources: ['Teatro Rival Petrobras (Bileto)'],
      sponsorshipEvidence: 'Espaço com patrocínio fixo: Teatro Rival Petrobras (grade oficial com bilheteria Sympla Bileto).',
      confidence: 'alta',
      source: 'scraper',
      scrapedAt: nowISO,
    });
  });

  return { events, checkedCount, httpStatus: response.status };
}

export const teatroRivalScraper: ScraperAdapter = {
  id: 'teatro-rival',
  name: 'Teatro Rival Petrobras (Bileto)',
  brand: 'petrobras',
  group: 'espacos-fixos',
  method: 'HTML + Bileto',
  windowDays: 120,
  async run() {
    const startedAt = Date.now();
    try {
      const primary = await scrapeRivalBiletoCards();
      if (primary.blockedReason) {
        return {
          events: [],
          report: buildReport({
            sourceId: this.id,
            sourceName: this.name,
            brand: this.brand,
            group: this.group,
            method: this.method,
            windowDays: this.windowDays,
            startedAt,
            events: [],
            statusOverride:
              primary.httpStatus === 403 || primary.httpStatus === 429 ? 'blocked' : 'error',
            httpStatus: primary.httpStatus,
            errorMessage: primary.blockedReason,
          }),
        };
      }

      let events = primary.events;
      let checked = primary.checkedCount;

      if (events.length === 0) {
        const fallback = await scrapeWpJson({
          sourceId: 'teatro-rival',
          endpoint: 'https://teatrorivalpetrobras.com.br/wp-json/wp/v2/posts?per_page=20',
          venueId: 'teatro-rival',
          venueName: 'Teatro Rival Petrobras',
          brand: 'petrobras',
          neighborhood: 'Centro (Cinelândia)',
          region: 'centro-lapa',
          defaultCategory: 'show',
          defaultPriceInfo: 'Consulte bilheteria do Rival',
          baseTags: ['petrobras', 'rival', 'cinelândia'],
        });
        events = fallback.events;
        checked += fallback.checkedCount;
      }

      return {
        events,
        report: buildReport({
          sourceId: this.id,
          sourceName: this.name,
          brand: this.brand,
          group: this.group,
          method: this.method,
          windowDays: this.windowDays,
          startedAt,
          events,
          checkedCount: checked,
        }),
      };
    } catch (error) {
      return {
        events: [],
        report: buildReport({
          sourceId: this.id,
          sourceName: this.name,
          brand: this.brand,
          group: this.group,
          method: this.method,
          windowDays: this.windowDays,
          startedAt,
          events: [],
          errorMessage: error instanceof Error ? error.message : 'Erro ao coletar Teatro Rival',
        }),
      };
    }
  },
};
