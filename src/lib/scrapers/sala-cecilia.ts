import { buildReport, type ScraperAdapter } from './types';
import { scrapeWpJson } from './wp-json';

export const salaCeciliaScraper: ScraperAdapter = {
  id: 'sala-cecilia',
  name: 'Sala Cecília Meireles',
  brand: 'petrobras',
  group: 'espacos-fixos',
  method: 'WP-JSON',
  windowDays: 120,
  async run() {
    const startedAt = Date.now();
    try {
      const { events, checkedCount } = await scrapeWpJson({
        sourceId: 'sala-cecilia',
        endpoint: 'https://salaceciliameireles.rj.gov.br/wp-json/wp/v2/concertos?per_page=25',
        venueId: 'sala-cecilia-meireles',
        venueName: 'Sala Cecília Meireles',
        brand: 'petrobras',
        neighborhood: 'Lapa',
        region: 'centro-lapa',
        defaultCategory: 'musica-classica',
        defaultPriceInfo: 'Consulte bilheteria da Sala Cecília',
        baseTags: ['petrobras', 'sala cecília', 'lapa', 'clássica'],
      });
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
          checkedCount,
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
          errorMessage: error instanceof Error ? error.message : 'Erro ao coletar Sala Cecília Meireles',
        }),
      };
    }
  },
};
