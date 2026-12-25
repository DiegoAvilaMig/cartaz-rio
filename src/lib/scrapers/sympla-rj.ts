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

const LISTING_URLS = [
  'https://www.sympla.com.br/eventos/rio-de-janeiro-rj?s=petrobras',
  'https://www.sympla.com.br/eventos/rio-de-janeiro-rj?s=claro',
  'https://www.sympla.com.br/eventos/rio-de-janeiro-rj',
  'https://www.sympla.com.br/eventos/rio-de-janeiro-rj/show-musica-festa',
  'https://www.sympla.com.br/eventos/rio-de-janeiro-rj/teatro-espetaculo',
];

export const symplaRjScraper: ScraperAdapter = {
  id: 'sympla-rj',
  name: 'Sympla RJ',
  brand: 'ambas',
  group: 'bilheterias',
  async run(context?: ScraperContext) {
    const startedAt = Date.now();
    try {
      const linkSet = new Set<string>();

      const pages = await Promise.allSettled(
        LISTING_URLS.map(async (url) => {
          const res = await fetchWithTimeout(url, BROWSER_HEADERS, 6000);
          if (!res.ok) return [];
          const html = await res.text();
          const matches = html.match(/https:\/\/www\.sympla\.com\.br\/evento\/[a-z0-9-]+\/\d+/g) ?? [];
          return matches;
        }),
      );

      for (const p of pages) {
        if (p.status === 'fulfilled') {
          for (const u of p.value) {
            linkSet.add(u);
          }
        }
      }

      const urls = Array.from(linkSet).slice(0, 24);
      const now = new Date();
      const nowISO = now.toISOString();
      let webLookupBudget = 5;

      const results = await mapWithConcurrency(urls, 5, async (url): Promise<CulturalEvent | null> => {
        try {
          const res = await fetchWithTimeout(url, BROWSER_HEADERS, 6000);
          if (!res.ok) return null;
          const html = await res.text();
          const $ = cheerio.load(html);

          const rawTitle =
            $('meta[property="og:title"]').attr('content') ||
            $('title').text() ||
            $('h1').first().text() ||
            '';
          const title = rawTitle
            .replace(/\s*em\s+Rio\s+de\s+Janeiro\s*-\s*Sympla.*$/i, '')
            .replace(/\s*-\s*Sympla.*$/i, '')
            .trim();
          if (!title || title.length < 4) return null;

          const description = ($('meta[property="og:description"]').attr('content') ?? '').trim();
          const bodyText = $('body').text().replace(/\s+/g, ' ').slice(0, 3500);

          const allowWebLookup = webLookupBudget > 0;
          if (allowWebLookup) webLookupBudget -= 1;

          const sponsor = await verifyEventSponsorship({
            title,
            description: `${description} ${bodyText}`,
            rouanetIndex: context?.rouanetIndex,
            allowWebLookup,
          });
          if (!sponsor) return null;

          const parsed =
            parseBrazilianDateRange(description, now) ??
            parseBrazilianDateRange(bodyText, now) ??
            parseBrazilianDateRange(title, now);
          if (!parsed) return null;

          const region = sponsor.venue?.region ?? inferRegionFromText(`${title} ${description} ${bodyText}`);

          return {
            id: `scraper-sympla-rj-${slugify(title).slice(0, 32)}-${parsed.startDate}`,
            title: title.slice(0, 140),
            brand: sponsor.brand,
            sponsorshipType: sponsor.venue ? 'fixo' : 'pontual',
            category: inferCategory(`${title} ${description}`, 'show'),
            ...(sponsor.venue ? { venueId: sponsor.venue.id } : {}),
            venueName: sponsor.venue?.name ?? 'Rio de Janeiro (ver página do evento)',
            neighborhood: sponsor.venue?.neighborhood ?? 'Rio de Janeiro',
            region: region === 'outra' ? 'zona-sul' : region,
            startDate: parsed.startDate,
            ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
            priceInfo:
              sponsor.brand === 'claro'
                ? 'Benefício Claro (consulte Sympla)'
                : 'Ingressos via Sympla',
            description: description.slice(0, 280) || `Evento encontrado na Sympla RJ.`,
            url,
            tags: [sponsor.brand, 'sympla'],
            status: 'confirmado',
            source: 'scraper',
            scrapedAt: nowISO,
            discoverySource: 'Sympla RJ',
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
          urls.length,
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
          error instanceof Error ? error.message : 'Erro ao vasculhar Sympla RJ',
        ),
      };
    }
  },
};
