import * as cheerio from 'cheerio';
import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import { fetchGoogleNewsRss, rssItemsToEvents } from './rss-helper';
import { isRioDeJaneiroEvent, verifyEventSponsorship } from './sponsorship-verifier';
import {
  BROWSER_HEADERS,
  buildReport,
  fetchWithTimeout,
  inferCategory,
  inferVenueAndNeighborhoodFromText,
  slugify,
  type ScraperAdapter,
  type ScraperContext,
} from './types';

interface DirectTicketingProbe {
  name: string;
  url: string;
}

const DIRECT_SSR_TICKETING_PROBES: DirectTicketingProbe[] = [
  { name: 'Fever RJ', url: 'https://feverup.com/pt/rio-de-janeiro' },
  { name: 'ElevenTickets', url: 'https://www.eleventickets.com/' },
  { name: 'Bilheteria Digital', url: 'https://www.bilheteriadigital.com/' },
  { name: 'Guichê Web', url: 'https://www.guicheweb.com.br/rio-de-janeiro' },
];

export const eventimDiscoveryScraper: ScraperAdapter = {
  id: 'eventim-rj',
  name: 'Eventim, Ticketmaster, Fever & Bilheterias BR',
  brand: 'ambas',
  group: 'bilheterias',
  method: 'HTML + RSS',
  windowDays: 240,
  async run(context?: ScraperContext) {
    const startedAt = Date.now();
    const notes: string[] = [];
    const now = new Date();
    const nowISO = now.toISOString();

    try {
      // 1) Índice público cobrindo Eventim, Ticketmaster, Uhuu, Ingresse, ElevenTickets, Fever, BlueTicket, Guichê Web e Bilheteria Digital
      const rssQueries = [
        '(eventim OR ticketmaster OR ingresse OR uhuu OR eleventickets) ("Petrobras" OR "Claro Clube" OR "patrocínio Claro" OR "Rio Open" OR "Teatro Claro") (Rio OR Jockey OR Copacabana OR Barra OR Lapa OR Flamengo)',
        '(feverup OR blueticket OR "guiche web" OR "bilheteria digital" OR "shotgun") ("Petrobras" OR "Claro Clube" OR "patrocínio Claro") (Rio OR Jockey OR "Marina da Glória" OR Copacabana)',
      ];

      const [rssBatches, directProbes] = await Promise.all([
        Promise.allSettled(rssQueries.map((q) => fetchGoogleNewsRss(q, 10000))),
        Promise.allSettled(
          DIRECT_SSR_TICKETING_PROBES.map(async (probe) => {
            const res = await fetchWithTimeout(probe.url, BROWSER_HEADERS, 9000);
            if (!res.ok) return { probe, ok: false, status: res.status, html: '' };
            const html = await res.text();
            return { probe, ok: true, status: res.status, html };
          }),
        ),
      ]);

      const rssItems = rssBatches.flatMap((b) => (b.status === 'fulfilled' ? b.value : []));
      const { events: rssEvents, checkedCount: rssChecked } = rssItemsToEvents({
        items: rssItems,
        sourceId: 'eventim-rj',
        discoverySource: 'Bilheterias BR (índice público)',
        maxAgeDays: 240,
        maxItems: 10,
        requireRio: true,
      });

      const directEvents: CulturalEvent[] = [];
      let directChecked = 0;

      for (const res of directProbes) {
        if (res.status !== 'fulfilled' || !res.value.ok) {
          if (res.status === 'fulfilled') {
            notes.push(`${res.value.probe.name}: HTTP ${res.value.status}`);
          }
          continue;
        }
        const { probe, html } = res.value;
        const $ = cheerio.load(html);
        const candidates: Array<{ title: string; url: string; desc: string; dateStr: string }> = [];

        // Extrai JSON-LD de eventos quando presente (ElevenTickets, Fever, etc.)
        $('script[type="application/ld+json"]').each((_, el) => {
          try {
            const parsed = JSON.parse($(el).html() || '{}') as Record<string, unknown>;
            const list = Array.isArray(parsed)
              ? parsed
              : Array.isArray(parsed['@graph'])
                ? (parsed['@graph'] as Record<string, unknown>[])
                : [parsed];
            for (const entry of list) {
              const type = String(entry['@type'] ?? '');
              if (!/Event|Festival|MusicEvent|TheaterEvent/i.test(type)) continue;
              const name = String(entry.name ?? '').trim();
              if (!name) continue;
              const link = String(entry.url ?? probe.url);
              const desc = String(entry.description ?? '');
              const start = String(entry.startDate ?? '');
              candidates.push({ title: name, url: link, desc, dateStr: start });
            }
          } catch {
            // ignora JSON inválido
          }
        });

        directChecked += Math.max(candidates.length, 1);
        notes.push(`${probe.name}: 200 OK (${candidates.length} JSON-LD)`);

        for (const c of candidates.slice(0, 20)) {
          const combined = `${c.title} ${c.desc}`;
          if (!isRioDeJaneiroEvent(combined)) continue;
          const parsedDate =
            parseBrazilianDateRange(c.dateStr.slice(0, 10), now) ??
            parseBrazilianDateRange(combined, now);
          if (!parsedDate) continue;

          const sponsor = await verifyEventSponsorship({
            title: c.title,
            description: combined,
            eventStartDate: parsedDate.startDate,
            eventUrl: c.url,
            rouanetIndex: context?.rouanetIndex,
            spcIndex: context?.spcIndex,
            allowWebLookup: false,
          });
          if (!sponsor) continue;

          const loc = inferVenueAndNeighborhoodFromText(combined);
          directEvents.push({
            id: `scraper-ticketing-${slugify(probe.name)}-${slugify(c.title).slice(0, 28)}-${parsedDate.startDate}`,
            title: c.title.slice(0, 140),
            brand: sponsor.brand,
            sponsorshipType: sponsor.venue ? 'fixo' : 'pontual',
            category: inferCategory(combined, 'show'),
            ...(sponsor.venue ? { venueId: sponsor.venue.id } : {}),
            venueName: sponsor.venue?.name ?? loc.venueName,
            neighborhood: sponsor.venue?.neighborhood ?? loc.neighborhood,
            region: sponsor.venue?.region ?? (loc.region === 'outra' ? 'centro-lapa' : loc.region),
            startDate: parsedDate.startDate,
            priceInfo: `Ingressos via ${probe.name}`,
            description: c.desc.slice(0, 260) || `Evento encontrado em ${probe.name}.`,
            url: c.url.startsWith('http') ? c.url : probe.url,
            sponsorshipProofUrl: sponsor.proofUrl ?? c.url,
            tags: [sponsor.brand, slugify(probe.name)],
            status: 'confirmado',
            certeza: sponsor.certeza,
            verifiedAt: nowISO,
            source: 'scraper',
            scrapedAt: nowISO,
            discoverySource: probe.name,
            discoverySources: [probe.name, ...(sponsor.corroboratingSources ?? [])],
            sponsorshipEvidence: sponsor.evidence,
            ...(sponsor.pronac ? { pronac: sponsor.pronac } : {}),
            confidence: sponsor.confidence,
          });
        }
      }

      const events = [...directEvents, ...rssEvents];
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
          checkedCount: rssChecked + directChecked,
          subSourceNotes: notes,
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
          errorMessage: error instanceof Error ? error.message : 'Erro nas bilheterias BR',
        }),
      };
    }
  },
};
