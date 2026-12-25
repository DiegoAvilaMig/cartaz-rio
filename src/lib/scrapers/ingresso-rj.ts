import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import { verifyEventSponsorship } from './sponsorship-verifier';
import {
  buildReport,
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
  name: 'Ingresso.com / Ingresse',
  brand: 'ambas',
  group: 'bilheterias',
  async run(context?: ScraperContext) {
    const startedAt = Date.now();
    try {
      const res = await fetchWithTimeout(
        'https://api-content.ingresso.com/v0/events/city/2',
        JSON_HEADERS,
        7000,
      );
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as unknown;
      if (!Array.isArray(data)) {
        throw new Error('Resposta inesperada da API Ingresso.com');
      }

      const items = (data as IngressoApiItem[]).slice(0, 60);
      const now = new Date();
      const nowISO = now.toISOString();
      const events: CulturalEvent[] = [];

      for (const item of items) {
        const title = (item.title ?? '').trim();
        if (!title || title.length < 3) continue;
        const description = (item.synopsis ?? '').trim();
        const extra = `${(item.genres ?? []).join(' ')} ${(item.tags ?? []).join(' ')}`;

        const sponsor = await verifyEventSponsorship({
          title,
          description: `${description} ${extra}`,
          rouanetIndex: context?.rouanetIndex,
          allowWebLookup: false,
        });
        if (!sponsor) continue;

        const parsedDate =
          (item.premiereDate?.localDate
            ? parseBrazilianDateRange(item.premiereDate.localDate.slice(0, 10), now)
            : null) ?? parseBrazilianDateRange(description, now);
        if (!parsedDate) continue;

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
          url: item.siteURL && item.siteURL.startsWith('http') ? item.siteURL : 'https://www.ingresso.com/',
          tags: [sponsor.brand, 'ingresso.com'],
          status: 'confirmado',
          source: 'scraper',
          scrapedAt: nowISO,
          discoverySource: 'Ingresso.com RJ',
          sponsorshipEvidence: sponsor.evidence,
          ...(sponsor.pronac ? { pronac: sponsor.pronac } : {}),
          confidence: sponsor.confidence,
        });
      }

      return {
        events,
        report: buildReport(
          this.id,
          this.name,
          this.brand,
          this.group,
          startedAt,
          events,
          undefined,
          items.length,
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
          error instanceof Error ? error.message : 'Erro ao consultar Ingresso.com / Ingresse',
        ),
      };
    }
  },
};
