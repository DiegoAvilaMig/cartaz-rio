import { fetchGoogleNewsRss, rssItemsToEvents } from './rss-helper';
import { buildReport, type ScraperAdapter } from './types';

export const empresasOficiaisScraper: ScraperAdapter = {
  id: 'empresas-oficiais',
  name: 'Sites Oficiais Petrobras & Claro',
  brand: 'ambas',
  group: 'empresas-portais',
  async run() {
    const startedAt = Date.now();
    try {
      const queries = [
        '(site:petrobras.com.br OR site:agencia.petrobras.com.br) (cultural OR festival OR show OR teatro OR exposição OR "Rio de Janeiro")',
        '(site:claro.com.br OR site:institutoclaro.org.br OR site:imprensa.claro.com.br) (show OR festival OR teatro OR evento OR "Rio de Janeiro" OR "Claro Clube")',
      ];

      const batches = await Promise.allSettled(queries.map((q) => fetchGoogleNewsRss(q, 7000)));
      const allItems = batches.flatMap((b) => (b.status === 'fulfilled' ? b.value : []));

      const { events, checkedCount } = rssItemsToEvents({
        items: allItems,
        sourceId: 'empresas-oficiais',
        discoverySource: 'Canal oficial Claro / Petrobras',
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
          error instanceof Error ? error.message : 'Erro nos canais oficiais das empresas',
        ),
      };
    }
  },
};
