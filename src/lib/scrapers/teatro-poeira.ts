import * as cheerio from 'cheerio';
import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import {
  BROWSER_HEADERS,
  buildReport,
  detectWafBlock,
  fetchWithTimeout,
  slugify,
  type ScraperAdapter,
} from './types';

export const teatroPoeiraScraper: ScraperAdapter = {
  id: 'teatro-poeira',
  name: 'Teatro Poeira / Poeirinha',
  brand: 'petrobras',
  group: 'espacos-fixos',
  method: 'HTML',
  windowDays: 120,
  async run() {
    const startedAt = Date.now();
    try {
      const response = await fetchWithTimeout(
        'https://www.teatropoeira.com.br/',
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

      $('a, article, .espetaculo, .card, .programacao').each((_, el) => {
        checked += 1;
        const $el = $(el);
        const title = $el.find('h1, h2, h3, h4').first().text().replace(/\s+/g, ' ').trim();
        if (!title || title.length < 4 || title.length > 100) return;
        const lower = title.toLowerCase();
        if (/(teatro poeira|contato|sobre|ingressos|menu|home)/.test(lower)) return;

        const blockText = $el.text().replace(/\s+/g, ' ').trim();
        const parsed = parseBrazilianDateRange(blockText, now);
        if (!parsed || (parsed.endDate ?? parsed.startDate) < minDateISO) return;

        const key = `${slugify(title)}-${parsed.startDate}`;
        if (seen.has(key)) return;
        seen.add(key);

        const href = $el.is('a') ? $el.attr('href') : $el.find('a').first().attr('href');
        const url = href
          ? href.startsWith('http')
            ? href
            : new URL(href, 'https://www.teatropoeira.com.br/').toString()
          : 'https://www.teatropoeira.com.br/';

        events.push({
          id: `scraper-teatro-poeira-${key}`,
          title,
          brand: 'petrobras',
          sponsorshipType: 'fixo',
          category: 'teatro',
          venueId: 'teatro-poeira',
          venueName: 'Teatro Poeira / Poeirinha',
          neighborhood: 'Botafogo',
          region: 'zona-sul',
          startDate: parsed.startDate,
          ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
          priceInfo: 'Consulte bilheteria do Teatro Poeira',
          description: blockText.slice(0, 220),
          url,
          sponsorshipProofUrl: url,
          tags: ['petrobras', 'teatro', 'poeira', 'botafogo'],
          status: 'confirmado',
          certeza: 'confirmado',
          verifiedAt: nowISO,
          discoverySource: 'Teatro Poeira / Poeirinha',
          discoverySources: ['Teatro Poeira / Poeirinha'],
          sponsorshipEvidence: 'Espaço com patrocínio fixo Petrobras: Teatro Poeira / Poeirinha.',
          confidence: 'alta',
          source: 'scraper',
          scrapedAt: nowISO,
        });
      });

      return {
        events: events.slice(0, 12),
        report: buildReport({
          sourceId: this.id,
          sourceName: this.name,
          brand: this.brand,
          group: this.group,
          method: this.method,
          windowDays: this.windowDays,
          startedAt,
          events: events.slice(0, 12),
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
          errorMessage: error instanceof Error ? error.message : 'Erro ao coletar Teatro Poeira',
        }),
      };
    }
  },
};
