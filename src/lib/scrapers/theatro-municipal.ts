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

export const theatroMunicipalScraper: ScraperAdapter = {
  id: 'theatro-municipal',
  name: 'Theatro Municipal RJ',
  brand: 'petrobras',
  group: 'espacos-fixos',
  async run() {
    const startedAt = Date.now();
    try {
      const response = await fetchWithTimeout('https://theatromunicipal.rj.gov.br/', BROWSER_HEADERS, 7000);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const html = await response.text();
      const $ = cheerio.load(html);
      const now = new Date();
      const nowISO = now.toISOString();
      const seen = new Set<string>();
      const events: CulturalEvent[] = [];

      $('a[href*="/evento/"], article, .evento, .programacao-item').each((_, el) => {
        const $el = $(el);
        const href = $el.is('a') ? $el.attr('href') : $el.find('a').first().attr('href');
        const title = ($el.find('h1, h2, h3, h4, .title').first().text() || $el.text())
          .replace(/\s+/g, ' ')
          .trim();
        if (!title || title.length < 5 || title.length > 130) return;

        const contextText = $el.parent().text().replace(/\s+/g, ' ').trim();
        const parsed = parseBrazilianDateRange(title, now) ?? parseBrazilianDateRange(contextText, now);
        if (!parsed) return;

        const key = `${slugify(title)}-${parsed.startDate}`;
        if (seen.has(key)) return;
        seen.add(key);

        events.push({
          id: `scraper-theatro-municipal-${key}`,
          title: title.slice(0, 120),
          brand: 'petrobras',
          sponsorshipType: 'fixo',
          category: inferCategory(`${title} ${contextText}`, 'musica-classica'),
          venueId: 'theatro-municipal',
          venueName: 'Theatro Municipal do Rio de Janeiro',
          neighborhood: 'Centro (Cinelândia)',
          region: 'centro-lapa',
          startDate: parsed.startDate,
          ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
          priceInfo: 'Consulte bilheteria do Theatro Municipal',
          description: 'Programação identificada no portal oficial do Theatro Municipal do Rio de Janeiro.',
          url: href && href.startsWith('http') ? href : 'https://theatromunicipal.rj.gov.br/',
          tags: ['petrobras', 'municipal', 'cinelândia'],
          status: 'confirmado',
          source: 'scraper',
          scrapedAt: nowISO,
        });
      });

      return {
        events: events.slice(0, 15),
        report: buildReport(this.id, this.name, this.brand, this.group, startedAt, events.slice(0, 15)),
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
          error instanceof Error ? error.message : 'Erro ao coletar Theatro Municipal',
        ),
      };
    }
  },
};
