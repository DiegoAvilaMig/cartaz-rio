import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import { verifyEventSponsorship } from './sponsorship-verifier';
import {
  buildReport,
  detectWafBlock,
  fetchWithTimeout,
  inferCategory,
  JSON_HEADERS,
  slugify,
  type ScraperAdapter,
  type ScraperContext,
} from './types';

interface IngressoApiItem {
  id?: string;
  title?: string;
  synopsis?: string;
  siteURL?: string;
  premiereDate?: { localDate?: string };
  genres?: string[];
  tags?: string[];
}

export const ingressoRjScraper: ScraperAdapter = {
  id: 'ingresso-rj',
  name: 'Ingresso.com RJ',
  brand: 'ambas',
  group: 'bilheterias',
  method: 'API REST',
  windowDays: 90,
  async run(context?: ScraperContext) {
    const startedAt = Date.now();
    try {
      const res = await fetchWithTimeout(
        'https://api-content.ingresso.com/v0/events/city/2',
        JSON_HEADERS,
        10000,
      );
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        const waf = detectWafBlock(res.status, txt);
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
            httpStatus: res.status,
            errorMessage: waf ?? `HTTP ${res.status}`,
          }),
        };
      }
      const data = (await res.json()) as unknown;
      if (!Array.isArray(data)) {
        throw new Error('Resposta inesperada da API Ingresso.com');
      }

      // Varre toda a lista da cidade 2 (Rio de Janeiro) sem limitar a 60
      const items = data as IngressoApiItem[];
      const now = new Date();
      const nowISO = now.toISOString();
      const events: CulturalEvent[] = [];

      for (const item of items) {
        const title = (item.title ?? '').trim();
        if (!title || title.length < 3) continue;
        const description = (item.synopsis ?? '').trim();
        const extra = `${(item.genres ?? []).join(' ')} ${(item.tags ?? []).join(' ')}`;

        const parsedDate =
          (item.premiereDate?.localDate
            ? parseBrazilianDateRange(item.premiereDate.localDate.slice(0, 10), now)
            : null) ?? parseBrazilianDateRange(description, now);
        if (!parsedDate) continue;

        const url =
          item.siteURL && item.siteURL.startsWith('http')
            ? item.siteURL
            : 'https://www.ingresso.com/';

        const sponsor = await verifyEventSponsorship({
          title,
          description: `${description} ${extra}`,
          eventStartDate: parsedDate.startDate,
          eventUrl: url,
          rouanetIndex: context?.rouanetIndex,
          spcIndex: context?.spcIndex,
          allowWebLookup: false,
        });
        if (!sponsor) continue;

        events.push({
          id: `scraper-ingresso-rj-${item.id || slugify(title)}-${parsedDate.startDate}`,
          title: title.slice(0, 140),
          brand: sponsor.brand,
          sponsorshipType: sponsor.venue ? 'fixo' : 'pontual',
          category: inferCategory(`${title} ${description}`, 'exposicao-cinema'),
          ...(sponsor.venue ? { venueId: sponsor.venue.id } : {}),
          venueName: sponsor.venue?.name ?? 'Circuitos RJ (Ingresso.com)',
          neighborhood: sponsor.venue?.neighborhood ?? 'Rio de Janeiro',
          region: sponsor.venue?.region ?? 'centro-lapa',
          startDate: parsedDate.startDate,
          priceInfo: 'Consulte sessões no Ingresso.com',
          description: description.slice(0, 260) || 'Evento identificado no Ingresso.com RJ.',
          url,
          sponsorshipProofUrl: sponsor.proofUrl ?? url,
          tags: [sponsor.brand, 'ingresso.com'],
          status: 'confirmado',
          certeza: sponsor.certeza,
          verifiedAt: nowISO,
          source: 'scraper',
          scrapedAt: nowISO,
          discoverySource: 'Ingresso.com RJ',
          discoverySources: ['Ingresso.com RJ', ...(sponsor.corroboratingSources ?? [])],
          sponsorshipEvidence: sponsor.evidence,
          ...(sponsor.pronac ? { pronac: sponsor.pronac } : {}),
          confidence: sponsor.confidence,
        });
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
          checkedCount: items.length,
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
          errorMessage: error instanceof Error ? error.message : 'Erro ao consultar Ingresso.com RJ',
        }),
      };
    }
  },
};
