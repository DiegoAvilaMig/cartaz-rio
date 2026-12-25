import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import { fetchGoogleNewsRss, rssItemsToEvents } from './rss-helper';
import {
  detectBrandSponsorshipInText,
  isRioDeJaneiroEvent,
  verifyEventSponsorship,
} from './sponsorship-verifier';
import {
  buildReport,
  fetchWithTimeout,
  inferCategory,
  inferVenueAndNeighborhoodFromText,
  JSON_HEADERS,
  slugify,
  stripHtml,
  type ScraperAdapter,
  type ScraperContext,
} from './types';
import type { WpPostItem } from './wp-json';

export const leisIncentivoRjScraper: ScraperAdapter = {
  id: 'leis-incentivo-rj',
  name: 'ICMS-RJ (SECEC), ISS Cultural & Editais',
  brand: 'ambas',
  group: 'leis-incentivo',
  method: 'WP-JSON + RSS',
  windowDays: 240,
  async run(context?: ScraperContext) {
    const startedAt = Date.now();
    const notes: string[] = [];
    const now = new Date();
    const nowISO = now.toISOString();
    const minDateISO = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const minPubDate = new Date(now.getTime() - 120 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    try {
      // 1) SECEC-RJ (Lei Estadual de Incentivo à Cultura / ICMS) via WP-JSON oficial
      const sececEndpoints = [
        'https://cultura.rj.gov.br/wp-json/wp/v2/posts?search=petrobras&per_page=10',
        'https://cultura.rj.gov.br/wp-json/wp/v2/posts?search=lei+estadual+de+incentivo&per_page=10',
        'https://cultura.rj.gov.br/wp-json/wp/v2/posts?search=claro&per_page=8',
      ];

      const sececResults = await Promise.allSettled(
        sececEndpoints.map(async (url) => {
          const res = await fetchWithTimeout(url, JSON_HEADERS, 12000);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = (await res.json()) as WpPostItem[];
          return Array.isArray(data) ? data : [];
        }),
      );

      const sececPosts = sececResults.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      const sececOk = sececResults.some((r) => r.status === 'fulfilled');
      notes.push(
        sececOk
          ? `SECEC-RJ WP-JSON OK (${sececPosts.length} posts)`
          : 'SECEC-RJ WP-JSON indisponível',
      );

      // 2) Google News RSS cobrindo ICMS-RJ, Desenvolve Cultura, ISS Cultural / SMC-Rio e DO-RJ
      const rssQueries = [
        '("Lei Rouanet" OR "ICMS" OR "Lei Estadual de Incentivo" OR "ISS Cultural" OR "Seleção Petrobras Cultural") ("Petrobras" OR "Claro") (show OR festival OR teatro OR exposição OR música OR carnaval) (Rio OR Jockey OR Copacabana OR Lapa OR Flamengo OR Barra)',
        '("SECEC" OR "Desenvolve Cultura" OR "ISS Cultural") ("Petrobras" OR "Claro") cultura Rio',
      ];

      const rssBatches = await Promise.allSettled(
        rssQueries.map((q) => fetchGoogleNewsRss(q, 10000)),
      );
      const allRssItems = rssBatches.flatMap((b) => (b.status === 'fulfilled' ? b.value : []));

      const rssOk = rssBatches.some((b) => b.status === 'fulfilled');
      if (!sececOk && !rssOk) {
        throw new Error('SECEC-RJ e Google News RSS falharam');
      }

      const { events: rssEvents, checkedCount: rssChecked } = rssItemsToEvents({
        items: allRssItems,
        sourceId: 'leis-incentivo-rj',
        discoverySource: 'ICMS-RJ / ISS Cultural / Editais',
        maxAgeDays: 240,
        maxItems: 12,
        requireRio: true,
      });

      const sececEvents: CulturalEvent[] = [];
      const seenSecec = new Set<string>();

      for (const post of sececPosts) {
        const pubDateISO = (post.date ?? '').slice(0, 10);
        if (pubDateISO && pubDateISO < minPubDate) continue;

        const title = stripHtml(post.title?.rendered ?? '');
        const excerpt = stripHtml(post.excerpt?.rendered ?? '');
        const body = stripHtml(post.content?.rendered ?? '').slice(0, 3000);
        const combined = `${title} ${excerpt} ${body}`;
        if (!title || title.length < 6) continue;
        // Rejeita ações no interior fluminense (ex.: Angra dos Reis, municípios fluminenses)
        if (/\b(angra dos reis|municipios fluminenses|interior do estado|baixada fluminense)\b/i.test(title)) {
          continue;
        }
        if (!isRioDeJaneiroEvent(combined)) continue;

        const pubRef = pubDateISO ? new Date(`${pubDateISO}T12:00:00Z`) : now;
        const parsed =
          parseBrazilianDateRange(title, pubRef) ??
          parseBrazilianDateRange(excerpt, pubRef) ??
          parseBrazilianDateRange(body, pubRef);
        if (!parsed || (parsed.endDate ?? parsed.startDate) < minDateISO) continue;

        const directSponsor = detectBrandSponsorshipInText(combined);
        const sponsor = directSponsor
          ? {
              brand: directSponsor.brand,
              evidence: `SECEC-RJ (ICMS Cultural): ${directSponsor.evidence}`,
              confidence: directSponsor.confidence,
              certeza: directSponsor.confidence === 'alta' ? ('confirmado' as const) : ('provavel' as const),
              proofUrl: post.link,
            }
          : await verifyEventSponsorship({
              title,
              description: combined,
              eventStartDate: parsed.startDate,
              eventUrl: post.link,
              rouanetIndex: context?.rouanetIndex,
              spcIndex: context?.spcIndex,
              allowWebLookup: false,
            });
        if (!sponsor) continue;

        const key = `${sponsor.brand}-${slugify(title).slice(0, 32)}-${parsed.startDate.slice(0, 7)}`;
        if (seenSecec.has(key)) continue;
        seenSecec.add(key);

        const loc = inferVenueAndNeighborhoodFromText(combined);
        const url = post.link && post.link.startsWith('http') ? post.link : 'https://cultura.rj.gov.br/';

        sececEvents.push({
          id: `scraper-secec-${post.id}`,
          title: title.slice(0, 140),
          brand: sponsor.brand,
          sponsorshipType: 'pontual',
          category: inferCategory(combined, 'festival'),
          venueName: loc.venueName,
          neighborhood: loc.neighborhood,
          region: loc.region === 'outra' ? 'centro-lapa' : loc.region,
          startDate: parsed.startDate,
          ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
          priceInfo: 'Projeto incentivado (ICMS-RJ / SECEC)',
          description: excerpt.slice(0, 280) || body.slice(0, 280),
          url,
          sponsorshipProofUrl: sponsor.proofUrl ?? url,
          tags: [sponsor.brand, 'icms-rj', 'secec-rj'],
          status: 'confirmado',
          certeza: sponsor.certeza,
          verifiedAt: nowISO,
          source: 'scraper',
          scrapedAt: nowISO,
          discoverySource: 'SECEC-RJ (ICMS Cultural)',
          discoverySources: ['SECEC-RJ (ICMS Cultural)'],
          sponsorshipEvidence: sponsor.evidence,
          ...(sponsor.pronac ? { pronac: sponsor.pronac } : {}),
          confidence: sponsor.confidence,
        });
      }

      const combinedEvents = [...sececEvents, ...rssEvents];
      notes.push('ISS Cultural (SMC-Rio WP-JSON retorna 401; monitorado via RSS)');

      return {
        events: combinedEvents,
        report: buildReport({
          sourceId: this.id,
          sourceName: this.name,
          brand: this.brand,
          group: this.group,
          method: this.method,
          windowDays: this.windowDays,
          startedAt,
          events: combinedEvents,
          checkedCount: sececPosts.length + rssChecked,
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
          errorMessage: error instanceof Error ? error.message : 'Erro ao consultar leis de incentivo RJ',
        }),
      };
    }
  },
};
