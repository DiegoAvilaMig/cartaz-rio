import * as cheerio from 'cheerio';
import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import {
  BROWSER_HEADERS,
  buildReport,
  detectWafBlock,
  fetchWithTimeout,
  inferVenueAndNeighborhoodFromText,
  slugify,
  type ScraperAdapter,
} from './types';

export const opesScraper: ScraperAdapter = {
  id: 'opes',
  name: 'Orquestra Petrobras Sinfônica',
  brand: 'petrobras',
  group: 'espacos-fixos',
  method: 'HTML',
  windowDays: 120,
  async run() {
    const startedAt = Date.now();
    const targetUrl = 'https://petrobrasinfonica.com.br/programacao/';
    try {
      const response = await fetchWithTimeout(targetUrl, BROWSER_HEADERS, 14000);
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

      // 1) Tenta blocos estruturados de concerto
      $('article, .evento, .concerto, .concert-item, a[href*="/evento/"], a[href*="/concerto/"]').each(
        (_, el) => {
          checked += 1;
          const $el = $(el);
          const title = ($el.find('h1, h2, h3, h4').first().text() || $el.text())
            .replace(/\s+/g, ' ')
            .trim();
          if (!title || title.length < 5 || title.length > 130) return;
          if (/^(programação|próximos concertos|sobre|contato)$/i.test(title)) return;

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
              : new URL(href, targetUrl).toString()
            : targetUrl;

          const loc = inferVenueAndNeighborhoodFromText(blockText);
          events.push({
            id: `scraper-opes-${key}`,
            title,
            brand: 'petrobras',
            sponsorshipType: 'fixo',
            category: 'musica-classica',
            venueId: 'orquestra-petrobras',
            venueName:
              loc.venueName !== 'Rio de Janeiro'
                ? `${loc.venueName} (OPES)`
                : 'Orquestra Petrobras Sinfônica',
            neighborhood: loc.neighborhood,
            region: loc.region === 'outra' ? 'centro-lapa' : loc.region,
            startDate: parsed.startDate,
            ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
            priceInfo: 'Consulte programação oficial OPES',
            description: blockText.slice(0, 260) || 'Concerto da Orquestra Petrobras Sinfônica.',
            url,
            sponsorshipProofUrl: url,
            tags: ['petrobras', 'orquestra', 'sinfônica', 'clássica'],
            status: 'confirmado',
            certeza: 'confirmado',
            verifiedAt: nowISO,
            discoverySource: 'Orquestra Petrobras Sinfônica',
            discoverySources: ['Orquestra Petrobras Sinfônica'],
            sponsorshipEvidence: 'Orquestra mantida com patrocínio máster Petrobras (agenda oficial).',
            confidence: 'alta',
            source: 'scraper',
            scrapedAt: nowISO,
          });
        },
      );

      // 2) Fallback textual para o layout "Próximos concertos: Qui 31 Dezembro Baile Sinfônico ... 20:00 . Praia de Copacabana"
      if (events.length === 0) {
        const cleanBody = $('body').text().replace(/\s+/g, ' ').trim();
        const sectionMatch = cleanBody.match(/Pr[óo]ximos concertos([\s\S]{10,600}?)(?:SOBRE|DOM SEG|PATROCINADORES)/i);
        if (sectionMatch) {
          checked += 1;
          const chunk = sectionMatch[1].trim();
          const parsed = parseBrazilianDateRange(chunk, now);
          if (parsed && (parsed.endDate ?? parsed.startDate) >= minDateISO) {
            const cleanedTitle = chunk
              .replace(/^(?:dom|seg|ter|qua|qui|sex|s[áa]b)\s+\d{1,2}\s+(?:de\s+)?[a-zç]+\s*/i, '')
              .replace(/\d{1,2}:\d{2}.*$/, '')
              .trim();
            const timeMatch = chunk.match(/\b(\d{1,2}:\d{2})\b/);
            const loc = inferVenueAndNeighborhoodFromText(chunk);
            if (cleanedTitle.length >= 5) {
              events.push({
                id: `scraper-opes-${slugify(cleanedTitle)}-${parsed.startDate}`,
                title: `${cleanedTitle} — Orquestra Petrobras Sinfônica`.slice(0, 140),
                brand: 'petrobras',
                sponsorshipType: 'fixo',
                category: 'musica-classica',
                venueId: 'orquestra-petrobras',
                venueName: 'Orquestra Petrobras Sinfônica',
                neighborhood: loc.neighborhood,
                region: loc.region === 'outra' ? 'zona-sul' : loc.region,
                startDate: parsed.startDate,
                ...(timeMatch ? { timeLabel: timeMatch[1] } : {}),
                priceInfo: 'Consulte programação oficial OPES',
                description: chunk.slice(0, 260),
                url: targetUrl,
                sponsorshipProofUrl: targetUrl,
                tags: ['petrobras', 'orquestra', 'sinfônica', 'opes'],
                status: 'confirmado',
                certeza: 'confirmado',
                verifiedAt: nowISO,
                discoverySource: 'Orquestra Petrobras Sinfônica',
                discoverySources: ['Orquestra Petrobras Sinfônica'],
                sponsorshipEvidence: 'Concerto publicado oficialmente em petrobrasinfonica.com.br/programacao/.',
                confidence: 'alta',
                source: 'scraper',
                scrapedAt: nowISO,
              });
            }
          }
        }
      }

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
          errorMessage: error instanceof Error ? error.message : 'Erro ao coletar OPES',
        }),
      };
    }
  },
};
