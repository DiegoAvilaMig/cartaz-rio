import * as cheerio from 'cheerio';
import { parseBrazilianDateRange } from '@/lib/date-parser';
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

export const theatroMunicipalScraper: ScraperAdapter = {
  id: 'theatro-municipal',
  name: 'Theatro Municipal RJ',
  brand: 'petrobras',
  group: 'espacos-fixos',
  method: 'HTML',
  windowDays: 120,
  async run() {
    const startedAt = Date.now();
    try {
      const response = await fetchWithTimeout(
        'https://theatromunicipal.rj.gov.br/',
        BROWSER_HEADERS,
        12000,
      );
      const html = await response.text();
      if (!response.ok) {
        const waf = detectWafBlock(response.status, html);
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
            statusOverride: waf ? 'blocked' : 'error',
            httpStatus: response.status,
            errorMessage: waf ?? `HTTP ${response.status}`,
          }),
        };
      }
      const $ = cheerio.load(html);
      const now = new Date();
      const nowISO = now.toISOString();
      const minDateISO = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      const seen = new Set<string>();
      const events: CulturalEvent[] = [];
      let checked = 0;

      $('a[href*="/evento/"], article, .evento, .programacao-item').each((_, el) => {
        checked += 1;
        const $el = $(el);
        const href = $el.is('a') ? $el.attr('href') : $el.find('a').first().attr('href');
        const title = ($el.find('h1, h2, h3, h4, .title').first().text() || $el.text())
          .replace(/\s+/g, ' ')
          .trim();
        if (!title || title.length < 5 || title.length > 130) return;

        const contextText = $el.parent().text().replace(/\s+/g, ' ').trim();
        const parsed =
          parseBrazilianDateRange(title, now) ?? parseBrazilianDateRange(contextText, now);
        if (!parsed || (parsed.endDate ?? parsed.startDate) < minDateISO) return;

        const key = `${slugify(title)}-${parsed.startDate}`;
        if (seen.has(key)) return;
        seen.add(key);

        const eventUrl = href && href.startsWith('http') ? href : 'https://theatromunicipal.rj.gov.br/';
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
          url: eventUrl,
          sponsorshipProofUrl: eventUrl,
          tags: ['petrobras', 'municipal', 'cinelândia'],
          status: 'confirmado',
          certeza: 'confirmado',
          verifiedAt: nowISO,
          discoverySource: 'Theatro Municipal RJ',
          discoverySources: ['Theatro Municipal RJ'],
          sponsorshipEvidence: 'Espaço com patrocínio oficial Petrobras: Theatro Municipal do Rio de Janeiro.',
          confidence: 'alta',
          source: 'scraper',
          scrapedAt: nowISO,
        });
      });

      return {
        events: events.slice(0, 15),
        report: buildReport({
          sourceId: this.id,
          sourceName: this.name,
          brand: this.brand,
          group: this.group,
          method: this.method,
          windowDays: this.windowDays,
          startedAt,
          events: events.slice(0, 15),
          checkedCount: Math.max(checked, 1),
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
          errorMessage: error instanceof Error ? error.message : 'Erro ao coletar Theatro Municipal',
        }),
      };
    }
  },
};
