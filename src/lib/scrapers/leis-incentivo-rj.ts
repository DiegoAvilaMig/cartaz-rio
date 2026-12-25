import { fetchGoogleNewsRss, rssItemsToEvents } from './rss-helper';
import { buildReport, type ScraperAdapter } from './types';

export const leisIncentivoRjScraper: ScraperAdapter = {
  id: 'leis-incentivo-rj',
  name: 'ICMS-RJ, ISS & Editais',
  brand: 'ambas',
  group: 'leis-incentivo',
  async run() {
    const startedAt = Date.now();
    try {
      const queries = [
        '("Lei Rouanet" OR "ICMS" OR "Lei de Incentivo" OR "Seleção Petrobras Cultural") ("Petrobras" OR "Claro") (show OR festival OR teatro OR exposição OR música) "Rio de Janeiro"',
        '"Seleção Petrobras Cultural" "Rio de Janeiro"',
      ];

      const batches = await Promise.allSettled(queries.map((q) => fetchGoogleNewsRss(q, 7000)));
      const allItems = batches.flatMap((b) => (b.status === 'fulfilled' ? b.value : []));

      const { events, checkedCount } = rssItemsToEvents({
        items: allItems,
        sourceId: 'leis-incentivo-rj',
        discoverySource: 'Leis de Incentivo / Editais',
        maxAgeDays: 240,
        maxItems: 10,
        requireRio: true,
      });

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
          checkedCount,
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
          error instanceof Error ? error.message : 'Erro ao consultar leis de incentivo RJ',
        ),
      };
    }
  },
};
