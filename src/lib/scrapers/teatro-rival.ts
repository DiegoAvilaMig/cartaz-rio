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
import { scrapeWpJson } from './wp-json';

async function scrapeRivalHtmlFallback(): Promise<CulturalEvent[]> {
  const response = await fetchWithTimeout('https://teatrorivalpetrobras.com.br/', BROWSER_HEADERS, 7000);
  if (!response.ok) return [];
  const html = await response.text();
  const $ = cheerio.load(html);
  const now = new Date();
  const nowISO = now.toISOString();
  const events: CulturalEvent[] = [];

  const seen = new Set<string>();
  $('article, .elementor-post, .e-loop-item').each((_, el) => {
    const title = $(el).find('h1, h2, h3, .elementor-post__title').first().text().trim();
    const link = $(el).find('a').first().attr('href') ?? 'https://teatrorivalpetrobras.com.br/';
    const fullText = $(el).text().replace(/\s+/g, ' ').trim();
    if (!title || title.length < 4 || title.length > 100) return;
    if (/^(programação|programacao|agenda|ingressos|home|menu|contato)$/i.test(title)) return;
    const parsed = parseBrazilianDateRange(title, now) ?? parseBrazilianDateRange(fullText, now);
    if (!parsed) return;
    const key = `${slugify(title)}-${parsed.startDate}`;
    if (seen.has(key)) return;
    seen.add(key);
    events.push({
      id: `scraper-teatro-rival-html-${key}`,
      title: title.slice(0, 140),
      brand: 'petrobras',
      sponsorshipType: 'fixo',
      category: inferCategory(`${title} ${fullText}`, 'show'),
      venueId: 'teatro-rival',
      venueName: 'Teatro Rival Petrobras',
      neighborhood: 'Centro (Cinelândia)',
      region: 'centro-lapa',
      startDate: parsed.startDate,
      ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
      priceInfo: 'Consulte bilheteria do Rival',
      description: fullText.slice(0, 240) || 'Evento publicado no site oficial do Teatro Rival Petrobras.',
      url: link.startsWith('http') ? link : 'https://teatrorivalpetrobras.com.br/',
      tags: ['petrobras', 'rival', 'cinelândia'],
      status: 'confirmado',
      source: 'scraper',
      scrapedAt: nowISO,
    });
  });

  return events.slice(0, 15);
}

export const teatroRivalScraper: ScraperAdapter = {
  id: 'teatro-rival',
  name: 'Teatro Rival Petrobras',
  brand: 'petrobras',
  group: 'espacos-fixos',
  async run() {
    const startedAt = Date.now();
    try {
      let events = await scrapeWpJson({
        sourceId: 'teatro-rival',
        endpoint: 'https://teatrorivalpetrobras.com.br/wp-json/wp/v2/posts?per_page=15',
        venueId: 'teatro-rival',
        venueName: 'Teatro Rival Petrobras',
        brand: 'petrobras',
        neighborhood: 'Centro (Cinelândia)',
        region: 'centro-lapa',
        defaultCategory: 'show',
        defaultPriceInfo: 'Consulte bilheteria do Rival',
        baseTags: ['petrobras', 'rival', 'cinelândia'],
      });
      if (events.length === 0) {
        events = await scrapeRivalHtmlFallback();
      }
      return {
        events,
        report: buildReport(this.id, this.name, this.brand, this.group, startedAt, events),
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
          error instanceof Error ? error.message : 'Erro ao coletar Teatro Rival',
        ),
      };
    }
  },
};
