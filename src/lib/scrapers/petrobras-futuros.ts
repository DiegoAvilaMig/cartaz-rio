import { buildReport, type ScraperAdapter } from './types';
import { scrapeWpJson } from './wp-json';

export const petrobrasFuturosScraper: ScraperAdapter = {
  id: 'petrobras-futuros',
  name: 'Petrobras Futuros',
  brand: 'petrobras',
  group: 'espacos-fixos',
  async run() {
    const startedAt = Date.now();
    try {
      const events = await scrapeWpJson({
        sourceId: 'petrobras-futuros',
        endpoint: 'https://petrobrasfuturos.com.br/wp-json/wp/v2/programacao?per_page=15',
        venueId: 'petrobras-futuros',
        venueName: 'Petrobras Futuros – Arte e Tecnologia',
        brand: 'petrobras',
        neighborhood: 'Flamengo',
        region: 'zona-sul',
        defaultCategory: 'exposicao-cinema',
        defaultPriceInfo: 'Gratuito ou preço popular (consulte Sympla)',
        baseTags: ['petrobras', 'futuros', 'flamengo'],
        filterItem: (_item, title) => {
          const lower = title.toLowerCase();
          if (lower.includes('catálogo digital') || lower.includes('leve com você')) return false;
          return true;
        },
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
          error instanceof Error ? error.message : 'Erro ao coletar Petrobras Futuros',
        ),
      };
    }
  },
};
