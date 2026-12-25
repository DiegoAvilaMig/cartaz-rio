import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import {
  detectBrandSponsorshipInText,
  isRioDeJaneiroEvent,
  matchFixedVenue,
} from './sponsorship-verifier';
import {
  buildReport,
  fetchWithTimeout,
  inferCategory,
  inferRegionFromText,
  JSON_HEADERS,
  slugify,
  stripHtml,
  type ScraperAdapter,
} from './types';
import type { WpPostItem } from './wp-json';

const PORTAL_ENDPOINTS = [
  {
    name: 'Sopa Cultural',
    url: 'https://sopacultural.com/wp-json/wp/v2/posts?search=petrobras&per_page=10',
  },
  {
    name: 'Sopa Cultural',
    url: 'https://sopacultural.com/wp-json/wp/v2/posts?search=teatro+claro&per_page=10',
  },
  {
    name: 'Mapa dos Festivais',
    url: 'https://mapadosfestivais.com.br/wp-json/wp/v2/posts?search=petrobras&per_page=8',
  },
  {
    name: 'Mapa dos Festivais',
    url: 'https://mapadosfestivais.com.br/wp-json/wp/v2/posts?search=claro&per_page=8',
  },
];

export const portaisCulturaisRjScraper: ScraperAdapter = {
  id: 'portais-culturais-rj',
  name: 'Sopa Cultural & Mapa dos Festivais',
  brand: 'ambas',
  group: 'empresas-portais',
  async run() {
    const startedAt = Date.now();
    try {
      const now = new Date();
      const nowISO = now.toISOString();
      const minDateISO = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      const responses = await Promise.allSettled(
        PORTAL_ENDPOINTS.map(async (ep) => {
          const res = await fetchWithTimeout(ep.url, JSON_HEADERS, 7000);
          if (!res.ok) return [];
          const data = (await res.json()) as WpPostItem[];
          return Array.isArray(data) ? data.map((item) => ({ portal: ep.name, item })) : [];
        }),
      );

      const rawEntries = responses.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      const events: CulturalEvent[] = [];
      const seen = new Set<string>();

      for (const { portal, item } of rawEntries) {
        const title = stripHtml(item.title?.rendered ?? '');
        const excerpt = stripHtml(item.excerpt?.rendered ?? '');
        const contentSnippet = stripHtml((item.content?.rendered ?? '').slice(0, 1200));
        const combined = `${title} ${excerpt} ${contentSnippet}`;
        if (!title || title.length < 5) continue;

        if (!isRioDeJaneiroEvent(combined)) continue;

        const titleBrand = detectBrandSponsorshipInText(title);
        const venue = matchFixedVenue(title) ?? matchFixedVenue(excerpt) ?? matchFixedVenue(combined);
        const brandMatch =
          titleBrand ??
          (venue
            ? {
                brand: venue.brand,
                evidence: `Espaço com patrocínio fixo: ${venue.name}`,
                confidence: 'alta' as const,
              }
            : detectBrandSponsorshipInText(combined));
        if (!brandMatch) continue;

        const matchingVenue = venue && venue.brand === brandMatch.brand ? venue : null;

        const parsed =
          parseBrazilianDateRange(title, now) ??
          parseBrazilianDateRange(excerpt, now) ??
          parseBrazilianDateRange(contentSnippet, now) ??
          (item.date ? parseBrazilianDateRange(item.date.slice(0, 10), now) : null);
        if (!parsed) continue;
        if ((parsed.endDate ?? parsed.startDate) < minDateISO) continue;

        const key = `${brandMatch.brand}-${slugify(title).slice(0, 32)}-${parsed.startDate.slice(0, 7)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const region = matchingVenue?.region ?? inferRegionFromText(combined);

        events.push({
          id: `scraper-portal-${slugify(portal)}-${item.id}`,
          title: title.slice(0, 140),
          brand: brandMatch.brand,
          sponsorshipType: matchingVenue ? 'fixo' : 'pontual',
          category: inferCategory(combined, 'festival'),
          ...(matchingVenue ? { venueId: matchingVenue.id } : {}),
          venueName: matchingVenue?.name ?? 'Rio de Janeiro (ver matéria)',
          neighborhood: matchingVenue?.neighborhood ?? 'Rio de Janeiro',
          region: region === 'outra' ? 'centro-lapa' : region,
          startDate: parsed.startDate,
          ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
          priceInfo: 'Consulte informações no link oficial',
          description: excerpt.slice(0, 280) || contentSnippet.slice(0, 280),
          url: item.link && item.link.startsWith('http') ? item.link : 'https://sopacultural.com/',
          tags: [brandMatch.brand, slugify(portal)],
          status: 'confirmado',
          source: 'scraper',
          scrapedAt: nowISO,
          discoverySource: portal,
          sponsorshipEvidence: brandMatch.evidence,
          confidence: brandMatch.confidence,
        });
      }

      return {
        events: events.slice(0, 14),
        report: buildReport(
          this.id,
          this.name,
          this.brand,
          this.group,
          startedAt,
          events.slice(0, 14),
          undefined,
          rawEntries.length,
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
          error instanceof Error ? error.message : 'Erro nos portais culturais RJ',
        ),
      };
    }
  },
};
