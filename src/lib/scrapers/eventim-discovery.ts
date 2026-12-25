import { fetchGoogleNewsRss, rssItemsToEvents } from './rss-helper';
import { buildReport, type ScraperAdapter } from './types';

export const eventimDiscoveryScraper: ScraperAdapter = {
  id: 'eventim-rj',
  name: 'Eventim (índice público)',
  brand: 'ambas',
  group: 'bilheterias',
  async run() {
    const startedAt = Date.now();
    try {
      const items = await fetchGoogleNewsRss(
        '(eventim) ("Petrobras" OR "Claro Clube" OR "patrocínio Claro" OR "Rio Open") "Rio de Janeiro"',
        7000,
      );
      const { events, checkedCount } = rssItemsToEvents({
        items,
        sourceId: 'eventim-rj',
        discoverySource: 'Eventim (índice público)',
        maxAgeDays: 240,
        maxItems: 8,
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
          error instanceof Error ? error.message : 'Erro na descoberta Eventim',
        ),
      };
    }
  },
};
