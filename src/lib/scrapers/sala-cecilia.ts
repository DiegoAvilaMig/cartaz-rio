import { buildReport, type ScraperAdapter } from './types';
import { scrapeWpJson } from './wp-json';

export const salaCeciliaScraper: ScraperAdapter = {
  id: 'sala-cecilia',
  name: 'Sala Cecília Meireles',
  brand: 'petrobras',
  group: 'espacos-fixos',
  async run() {
    const startedAt = Date.now();
    try {
      const events = await scrapeWpJson({
        sourceId: 'sala-cecilia',
        endpoint: 'https://salaceciliameireles.rj.gov.br/wp-json/wp/v2/concertos?per_page=15',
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
        report: buildReport(this.id, this.name, this.brand, this.group, startedAt, events),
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
          error instanceof Error ? error.message : 'Erro ao coletar Sala Cecília Meireles',
        ),
      };
    }
  },
};
