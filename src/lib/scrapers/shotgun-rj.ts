import * as cheerio from 'cheerio';
import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import { verifyEventSponsorship } from './sponsorship-verifier';
import {
  BROWSER_HEADERS,
  buildReport,
  fetchWithTimeout,
  inferCategory,
  inferRegionFromText,
  mapWithConcurrency,
  slugify,
  type ScraperAdapter,
  type ScraperContext,
} from './types';

interface ShotgunEventLd {
  '@type'?: string;
  name?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
  location?: {
    name?: string;
    address?: { streetAddress?: string; addressLocality?: string };
  };
  organizer?: { name?: string };
}

export const shotgunRjScraper: ScraperAdapter = {
  id: 'shotgun-rj',
  name: 'Shotgun RJ',
  brand: 'ambas',
  group: 'bilheterias',
  async run(context?: ScraperContext) {
    const startedAt = Date.now();
    try {
      const listRes = await fetchWithTimeout(
        'https://shotgun.live/pt-br/cities/rio-de-janeiro',
        BROWSER_HEADERS,
        7000,
      );
      if (!listRes.ok) {
        throw new Error(`HTTP ${listRes.status}`);
      }
      const listHtml = await listRes.text();
      const matches = listHtml.match(/\/pt-br\/events\/[a-z0-9-]+/g) ?? [];
      const slugs = Array.from(new Set(matches)).slice(0, 16);

      const now = new Date();
      const nowISO = now.toISOString();
      let webLookupBudget = 4;

      const results = await mapWithConcurrency(slugs, 4, async (slug): Promise<CulturalEvent | null> => {
        const url = `https://shotgun.live${slug}`;
        try {
          const res = await fetchWithTimeout(url, BROWSER_HEADERS, 6000);
          if (!res.ok) return null;
          const html = await res.text();
          const $ = cheerio.load(html);

          let eventLd: ShotgunEventLd | null = null;
          $('script[type="application/ld+json"]').each((_, el) => {
            if (eventLd) return;
            try {
              const parsed = JSON.parse($(el).html() || '{}') as ShotgunEventLd;
              if (
                parsed['@type'] === 'MusicEvent' ||
                parsed['@type'] === 'Event' ||
                parsed['@type'] === 'Festival'
              ) {
                eventLd = parsed;
              }
            } catch {
              // ignora json invalido
            }
          });

          const ld = eventLd as ShotgunEventLd | null;
          const title = (ld?.name || $('meta[property="og:title"]').attr('content') || '').trim();
          if (!title || title.length < 3) return null;

          const venueName = ld?.location?.name || 'Rio de Janeiro';
          const description = (ld?.description || $('meta[property="og:description"]').attr('content') || '').trim();
          const organizerName = ld?.organizer?.name || '';

          const allowWebLookup = webLookupBudget > 0;
          if (allowWebLookup) webLookupBudget -= 1;

          const sponsor = await verifyEventSponsorship({
            title,
            venueName,
            description: `${organizerName} ${description}`,
            rouanetIndex: context?.rouanetIndex,
            allowWebLookup,
          });
          if (!sponsor) return null;

          const parsedDate =
            (ld?.startDate ? parseBrazilianDateRange(ld.startDate.slice(0, 10), now) : null) ??
            parseBrazilianDateRange(description, now);
          if (!parsedDate) return null;

          const endParsed = ld?.endDate ? parseBrazilianDateRange(ld.endDate.slice(0, 10), now) : null;
          const region = sponsor.venue?.region ?? inferRegionFromText(`${venueName} ${description}`);

          return {
            id: `scraper-shotgun-rj-${slugify(title).slice(0, 32)}-${parsedDate.startDate}`,
            title: title.slice(0, 140),
            brand: sponsor.brand,
            sponsorshipType: sponsor.venue ? 'fixo' : 'pontual',
            category: inferCategory(`${title} ${description}`, 'festival'),
            ...(sponsor.venue ? { venueId: sponsor.venue.id } : {}),
            venueName: sponsor.venue?.name ?? venueName,
            neighborhood: sponsor.venue?.neighborhood ?? (ld?.location?.address?.addressLocality || 'Rio de Janeiro'),
            region: region === 'outra' ? 'centro-lapa' : region,
            startDate: parsedDate.startDate,
            ...(endParsed && endParsed.startDate > parsedDate.startDate
              ? { endDate: endParsed.startDate }
              : {}),
            priceInfo: 'Ingressos via Shotgun',
            description: description.slice(0, 280) || 'Evento encontrado na Shotgun RJ.',
            url,
            tags: [sponsor.brand, 'shotgun', 'festa'],
            status: 'confirmado',
            source: 'scraper',
            scrapedAt: nowISO,
            discoverySource: 'Shotgun RJ',
            sponsorshipEvidence: sponsor.evidence,
            ...(sponsor.pronac ? { pronac: sponsor.pronac } : {}),
            confidence: sponsor.confidence,
          };
        } catch {
          return null;
        }
      });

      const events = results.filter((e): e is CulturalEvent => e !== null);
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
          slugs.length,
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
          error instanceof Error ? error.message : 'Erro ao vasculhar Shotgun RJ',
        ),
      };
    }
  },
};
