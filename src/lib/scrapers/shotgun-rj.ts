import * as cheerio from 'cheerio';
import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import { isRioDeJaneiroEvent, verifyEventSponsorship } from './sponsorship-verifier';
import {
  BROWSER_HEADERS,
  buildReport,
  detectWafBlock,
  fetchWithTimeout,
  inferCategory,
  inferVenueAndNeighborhoodFromText,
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
  method: 'HTML / JSON-LD',
  windowDays: 90,
  async run(context?: ScraperContext) {
    const startedAt = Date.now();
    try {
      const listRes = await fetchWithTimeout(
        'https://shotgun.live/pt-br/cities/rio-de-janeiro',
        BROWSER_HEADERS,
        9000,
      );
      const listHtml = await listRes.text();

      if (!listRes.ok) {
        const wafReason = detectWafBlock(listRes.status, listHtml);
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
            statusOverride: wafReason ? 'blocked' : 'error',
            httpStatus: listRes.status,
            errorMessage: wafReason
              ? `${wafReason} — eventos Shotgun são cruzados via portais RJ e SALIC`
              : `HTTP ${listRes.status}`,
          }),
        };
      }

      const matches = listHtml.match(/\/pt-br\/(?:events|festivals)\/[a-z0-9-]+/g) ?? [];
      const slugs = Array.from(new Set(matches)).slice(0, 20);

      const now = new Date();
      const nowISO = now.toISOString();
      let webLookupBudget = 4;

      const results = await mapWithConcurrency(slugs, 3, async (slug): Promise<CulturalEvent | null> => {
        const url = `https://shotgun.live${slug}`;
        try {
          const res = await fetchWithTimeout(url, BROWSER_HEADERS, 7000);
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
          const description = (
            ld?.description ||
            $('meta[property="og:description"]').attr('content') ||
            ''
          ).trim();
          const organizerName = ld?.organizer?.name || '';
          const combined = `${title} ${venueName} ${organizerName} ${description}`;

          if (!isRioDeJaneiroEvent(combined)) return null;

          const parsedDate =
            (ld?.startDate ? parseBrazilianDateRange(ld.startDate.slice(0, 10), now) : null) ??
            parseBrazilianDateRange(description, now);
          if (!parsedDate) return null;

          const allowWebLookup = webLookupBudget > 0;
          if (allowWebLookup) webLookupBudget -= 1;

          const sponsor = await verifyEventSponsorship({
            title,
            venueName,
            description: `${organizerName} ${description}`,
            eventStartDate: parsedDate.startDate,
            eventUrl: url,
            rouanetIndex: context?.rouanetIndex,
            spcIndex: context?.spcIndex,
            allowWebLookup,
          });
          if (!sponsor) return null;

          const endParsed = ld?.endDate ? parseBrazilianDateRange(ld.endDate.slice(0, 10), now) : null;
          const loc = inferVenueAndNeighborhoodFromText(combined);

          return {
            id: `scraper-shotgun-rj-${slugify(title).slice(0, 32)}-${parsedDate.startDate}`,
            title: title.slice(0, 140),
            brand: sponsor.brand,
            sponsorshipType: sponsor.venue ? 'fixo' : 'pontual',
            category: inferCategory(`${title} ${description}`, 'festival'),
            ...(sponsor.venue ? { venueId: sponsor.venue.id } : {}),
            venueName: sponsor.venue?.name ?? (venueName !== 'Rio de Janeiro' ? venueName : loc.venueName),
            neighborhood:
              sponsor.venue?.neighborhood ??
              (ld?.location?.address?.addressLocality || loc.neighborhood),
            region: sponsor.venue?.region ?? (loc.region === 'outra' ? 'centro-lapa' : loc.region),
            startDate: parsedDate.startDate,
            ...(endParsed && endParsed.startDate > parsedDate.startDate
              ? { endDate: endParsed.startDate }
              : {}),
            priceInfo: 'Ingressos via Shotgun',
            description: description.slice(0, 280) || 'Evento encontrado na Shotgun RJ.',
            url,
            sponsorshipProofUrl: sponsor.proofUrl ?? url,
            tags: [sponsor.brand, 'shotgun', 'festa'],
            status: 'confirmado',
            certeza: sponsor.certeza,
            verifiedAt: nowISO,
            source: 'scraper',
            scrapedAt: nowISO,
            discoverySource: 'Shotgun RJ',
            discoverySources: ['Shotgun RJ', ...(sponsor.corroboratingSources ?? [])],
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
        report: buildReport({
          sourceId: this.id,
          sourceName: this.name,
          brand: this.brand,
          group: this.group,
          method: this.method,
          windowDays: this.windowDays,
          startedAt,
          events,
          checkedCount: slugs.length,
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
          errorMessage: error instanceof Error ? error.message : 'Erro ao vasculhar Shotgun RJ',
        }),
      };
    }
  },
};
