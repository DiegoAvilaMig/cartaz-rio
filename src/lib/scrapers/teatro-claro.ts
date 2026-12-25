import * as cheerio from 'cheerio';
import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import {
  BROWSER_HEADERS,
  buildReport,
  fetchWithTimeout,
  inferCategory,
  mapWithConcurrency,
  slugify,
  type ScraperAdapter,
} from './types';

function cleanUhuuTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\s*\|\s*Uhuu.*$/i, '')
    .replace(/\s*-\s*\d{1,2}\s*(?:a|e|-)\s*\d{1,2}\s*de\s+[a-zç]+.*$/i, '')
    .replace(/\s*-\s*\d{1,2}\s*de\s+[a-zç]+.*$/i, '')
    .trim();
}

export const teatroClaroScraper: ScraperAdapter = {
  id: 'teatro-claro',
  name: 'Teatro Claro MAIS RJ (Uhuu)',
  brand: 'claro',
  group: 'espacos-fixos',
  async run() {
    const startedAt = Date.now();
    try {
      const response = await fetchWithTimeout('https://teatroclaromaisrj.com.br/', BROWSER_HEADERS, 7000);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const html = await response.text();
      const $ = cheerio.load(html);
      const now = new Date();
      const nowISO = now.toISOString();

      const uhuuUrls = new Set<string>();
      $('a[href*="uhuu.com/evento/"]').each((_, el) => {
        const href = $(el).attr('href');
        if (href && href.includes('/rj/rio-de-janeiro/')) {
          uhuuUrls.add(href.split('?')[0]);
        }
      });

      const urls = Array.from(uhuuUrls).slice(0, 16);
      const fetched = await mapWithConcurrency(urls, 4, async (url): Promise<CulturalEvent | null> => {
        try {
          const evRes = await fetchWithTimeout(url, BROWSER_HEADERS, 6000);
          if (!evRes.ok) return null;
          const evHtml = await evRes.text();
          const $ev = cheerio.load(evHtml);

          const rawTitle =
            $ev('meta[property="og:title"]').attr('content') ||
            $ev('title').text() ||
            $ev('h1').first().text() ||
            '';
          const title = cleanUhuuTitle(rawTitle);
          if (!title || title.length < 3) return null;

          const pageTitle = $ev('title').text();
          const ogDesc = $ev('meta[property="og:description"]').attr('content') ?? '';
          const bodyText = $ev('body').text().replace(/\s+/g, ' ').slice(0, 2000);

          const parsed =
            parseBrazilianDateRange(pageTitle, now) ??
            parseBrazilianDateRange(rawTitle, now) ??
            parseBrazilianDateRange(ogDesc, now) ??
            parseBrazilianDateRange(bodyText, now);
          if (!parsed) return null;

          const cleanDesc =
            ogDesc && !/garanta seu ingresso para os melhores eventos/i.test(ogDesc)
              ? ogDesc.slice(0, 260)
              : `Temporada oficial no Teatro Claro MAIS RJ (Copacabana). Consulte sessões e descontos Claro Clube na bilheteria Uhuu.`;

          return {
            id: `scraper-teatro-claro-uhuu-${slugify(title)}-${parsed.startDate}`,
            title: title.slice(0, 140),
            brand: 'claro',
            sponsorshipType: 'fixo',
            category: inferCategory(`${title} ${cleanDesc}`, 'teatro'),
            venueId: 'teatro-claro-rj',
            venueName: 'Teatro Claro MAIS RJ',
            neighborhood: 'Copacabana',
            region: 'zona-sul',
            startDate: parsed.startDate,
            ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
            priceInfo: 'Desconto Claro Clube (bilheteria Uhuu)',
            description: cleanDesc,
            url,
            tags: ['claro', 'teatro claro', 'uhuu', 'copacabana'],
            status: 'confirmado',
            source: 'scraper',
            scrapedAt: nowISO,
            discoverySource: 'Uhuu / Teatro Claro',
            sponsorshipEvidence: 'Espaço com patrocínio fixo: Teatro Claro MAIS RJ (Claro Clube).',
            confidence: 'alta',
          };
        } catch {
          return null;
        }
      });

      const events = fetched.filter((e): e is CulturalEvent => e !== null);
      const deduped = Array.from(
        new Map(events.map((e) => [`${slugify(e.title)}-${e.startDate}`, e])).values(),
      );

      return {
        events: deduped,
        report: buildReport(
          this.id,
          this.name,
          this.brand,
          this.group,
          startedAt,
          deduped,
          undefined,
          urls.length,
        ),
      };
    } catch (error) {
      return {
        events: [],
        report: buildReport(
          this.id,
          this.name,
          this.brand,
          this.group,
          startedAt,
          [],
          error instanceof Error ? error.message : 'Erro ao coletar Teatro Claro MAIS RJ',
        ),
      };
    }
  },
};
