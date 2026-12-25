import { fetchGoogleNewsRss, rssItemsToEvents } from './rss-helper';
import { buildReport, type ScraperAdapter } from './types';

export const googleNewsRjScraper: ScraperAdapter = {
  id: 'google-news-rj',
  name: 'Imprensa & Notícias RJ',
  brand: 'ambas',
  group: 'empresas-portais',
  async run() {
    const startedAt = Date.now();
    try {
      const queries = [
        'Petrobras (patrocínio OR patrocina OR apresenta OR parceria) (show OR festival OR festa OR teatro OR exposição OR bloco) "Rio de Janeiro"',
        '("Claro Clube" OR "patrocínio da Claro" OR "apresentado pela Claro" OR "patrocinadora máster") Claro (show OR festival OR festa OR teatro OR música) "Rio de Janeiro"',
      ];

      const batches = await Promise.allSettled(queries.map((q) => fetchGoogleNewsRss(q, 7000)));
      const allItems = batches.flatMap((b) => (b.status === 'fulfilled' ? b.value : []));

      const { events, checkedCount } = rssItemsToEvents({
        items: allItems,
        sourceId: 'google-news-rj',
        discoverySource: 'Google News RJ',
        maxAgeDays: 210,
        maxItems: 14,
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
          error instanceof Error ? error.message : 'Erro ao pesquisar Google News RJ',
        ),
      };
    }
  },
};
