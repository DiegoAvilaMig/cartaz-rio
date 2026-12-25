import * as cheerio from 'cheerio';
import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import {
  isRioDeJaneiroEvent,
  verifyEventSponsorship,
} from './sponsorship-verifier';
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

// Sympla ignora `?s=` quando a cidade está no caminho `/eventos/rio-de-janeiro-rj`.
// Por isso combinamos buscas globais `/eventos?s=...` (filtrando rigorosamente para Rio capital)
// com listagens da cidade do Rio de Janeiro.
const LISTING_URLS = [
  'https://www.sympla.com.br/eventos?s=petrobras',
  'https://www.sympla.com.br/eventos?s=petrobras+futuros',
  'https://www.sympla.com.br/eventos?s=claro+clube',
  'https://www.sympla.com.br/eventos?s=teatro+claro',
  'https://www.sympla.com.br/eventos?s=jockey+club',
  'https://www.sympla.com.br/eventos?s=marina+da+gloria',
  'https://www.sympla.com.br/eventos?s=fundicao+progresso',
  'https://www.sympla.com.br/eventos/rio-de-janeiro-rj/show-musica-festa',
  'https://www.sympla.com.br/eventos/rio-de-janeiro-rj/teatro-espetaculo',
];

export const symplaRjScraper: ScraperAdapter = {
  id: 'sympla-rj',
  name: 'Sympla RJ',
  brand: 'ambas',
  group: 'bilheterias',
  method: 'HTML',
  windowDays: 120,
  async run(context?: ScraperContext) {
    const startedAt = Date.now();
    try {
      const linkSet = new Set<string>();
      let okListings = 0;
      let blockedMsg: string | undefined;
      let lastHttpStatus: number | undefined;

      const pages = await mapWithConcurrency(LISTING_URLS, 4, async (url) => {
        try {
          const res = await fetchWithTimeout(url, BROWSER_HEADERS, 10000);
          lastHttpStatus = res.status;
          const html = await res.text();
          if (!res.ok) {
            const waf = detectWafBlock(res.status, html);
            if (waf) blockedMsg = waf;
            return [];
          }
          okListings += 1;
          return html.match(/https:\/\/www\.sympla\.com\.br\/evento\/[a-z0-9-]+\/\d+/g) ?? [];
        } catch {
          return [];
        }
      });

      if (okListings === 0) {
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
            statusOverride: blockedMsg ? 'blocked' : 'error',
            httpStatus: lastHttpStatus,
            errorMessage: blockedMsg ?? 'Todas as listagens Sympla falharam/timeout',
          }),
        };
      }

      for (const list of pages) {
        for (const u of list) linkSet.add(u);
      }

      const urls = Array.from(linkSet).slice(0, 32);
      const now = new Date();
      const nowISO = now.toISOString();
      const minDateISO = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      let webLookupBudget = 4;

      const results = await mapWithConcurrency(urls, 5, async (url): Promise<CulturalEvent | null> => {
        try {
          const res = await fetchWithTimeout(url, BROWSER_HEADERS, 9000);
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
          const bodyText = $('body').text().replace(/\s+/g, ' ').slice(0, 4500);
          const combined = `${rawTitle} ${description} ${bodyText}`;

          // Filtro geográfico estrito: rejeita eventos de fora da capital (ex.: Rio Claro - SP)
          if (!isRioDeJaneiroEvent(combined)) return null;

          const parsed =
            parseBrazilianDateRange(description, now) ??
            parseBrazilianDateRange(bodyText, now) ??
            parseBrazilianDateRange(title, now);
          if (!parsed || (parsed.endDate ?? parsed.startDate) < minDateISO) return null;

          const allowWebLookup = webLookupBudget > 0;
          if (allowWebLookup) webLookupBudget -= 1;

          const sponsor = await verifyEventSponsorship({
            title,
            description: combined,
            eventStartDate: parsed.startDate,
            eventUrl: url,
            rouanetIndex: context?.rouanetIndex,
            spcIndex: context?.spcIndex,
            allowWebLookup,
          });
          if (!sponsor) return null;

          const loc = inferVenueAndNeighborhoodFromText(combined);

          return {
            id: `scraper-sympla-rj-${slugify(title).slice(0, 32)}-${parsed.startDate}`,
            title: title.slice(0, 140),
            brand: sponsor.brand,
            sponsorshipType: sponsor.venue ? 'fixo' : 'pontual',
            category: inferCategory(`${title} ${description}`, 'show'),
            ...(sponsor.venue ? { venueId: sponsor.venue.id } : {}),
            venueName: sponsor.venue?.name ?? loc.venueName,
            neighborhood: sponsor.venue?.neighborhood ?? loc.neighborhood,
            region: sponsor.venue?.region ?? (loc.region === 'outra' ? 'zona-sul' : loc.region),
            startDate: parsed.startDate,
            ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
            priceInfo:
              sponsor.brand === 'claro'
                ? 'Benefício Claro (consulte Sympla)'
                : 'Ingressos via Sympla',
            description: description.slice(0, 280) || 'Evento encontrado na Sympla RJ.',
            url,
            sponsorshipProofUrl: sponsor.proofUrl ?? url,
            tags: [sponsor.brand, 'sympla'],
            status: 'confirmado',
            certeza: sponsor.certeza,
            verifiedAt: nowISO,
            source: 'scraper',
            scrapedAt: nowISO,
            discoverySource: 'Sympla RJ',
            discoverySources: ['Sympla RJ', ...(sponsor.corroboratingSources ?? [])],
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
          checkedCount: urls.length,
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
          errorMessage: error instanceof Error ? error.message : 'Erro ao vasculhar Sympla RJ',
        }),
      };
    }
  },
};
