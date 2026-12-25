import * as cheerio from 'cheerio';
import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import {
  BROWSER_HEADERS,
  buildReport,
  fetchWithTimeout,
  inferCategory,
  slugify,
  type ScraperAdapter,
} from './types';

export const teatroClaroScraper: ScraperAdapter = {
  id: 'teatro-claro',
  name: 'Teatro Claro MAIS RJ',
  brand: 'claro',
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
      const seen = new Set<string>();
      const events: CulturalEvent[] = [];

      $('article, .event, .espetaculo, .card, .slide, a[href*="/evento/"], a[href*="/espetaculo/"]').each(
        (_, el) => {
          const $el = $(el);
          const title = ($el.find('h1, h2, h3, h4, .title').first().text() || $el.attr('title') || '')
            .replace(/\s+/g, ' ')
            .trim();
          if (!title || title.length < 4 || title.length > 110) return;

          const blockText = $el.text().replace(/\s+/g, ' ').trim();
          const parsed = parseBrazilianDateRange(title, now) ?? parseBrazilianDateRange(blockText, now);
          if (!parsed) return;

          const key = `${slugify(title)}-${parsed.startDate}`;
          if (seen.has(key)) return;
          seen.add(key);

          const href = $el.is('a') ? $el.attr('href') : $el.find('a').first().attr('href');
          const url = href
            ? href.startsWith('http')
              ? href
              : new URL(href, 'https://teatroclaromaisrj.com.br/').toString()
            : 'https://teatroclaromaisrj.com.br/';

          events.push({
            id: `scraper-teatro-claro-${key}`,
            title,
            brand: 'claro',
            sponsorshipType: 'fixo',
            category: inferCategory(`${title} ${blockText}`, 'show'),
            venueId: 'teatro-claro-rj',
            venueName: 'Teatro Claro MAIS RJ',
            neighborhood: 'Copacabana',
            region: 'zona-sul',
            startDate: parsed.startDate,
            ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
            priceInfo: 'Desconto Claro Clube (consulte bilheteria)',
            description:
              blockText.slice(0, 220) || 'Espetáculo publicado no site oficial do Teatro Claro MAIS RJ.',
            url,
            tags: ['claro', 'teatro claro', 'copacabana'],
            status: 'confirmado',
            source: 'scraper',
            scrapedAt: nowISO,
          });
        },
      );

      return {
        events: events.slice(0, 15),
        report: buildReport(this.id, this.name, this.brand, startedAt, events.slice(0, 15)),
      };
    } catch (error) {
      return {
        events: [],
        report: buildReport(
          this.id,
          this.name,
          this.brand,
          startedAt,
          [],
          error instanceof Error ? error.message : 'Erro ao coletar Teatro Claro MAIS RJ',
        ),
      };
    }
  },
};
