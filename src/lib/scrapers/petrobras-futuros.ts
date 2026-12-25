import { buildReport, type ScraperAdapter } from './types';
import { scrapeWpJson } from './wp-json';

export const petrobrasFuturosScraper: ScraperAdapter = {
  id: 'petrobras-futuros',
  name: 'Petrobras Futuros',
  brand: 'petrobras',
  group: 'espacos-fixos',
  method: 'WP-JSON',
  windowDays: 120,
  async run() {
    const startedAt = Date.now();
    try {
      const { events, checkedCount } = await scrapeWpJson({
        sourceId: 'petrobras-futuros',
        endpoint: 'https://petrobrasfuturos.com.br/wp-json/wp/v2/programacao?per_page=30',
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
          errorMessage: error instanceof Error ? error.message : 'Erro ao coletar Petrobras Futuros',
        }),
      };
    }
  },
};
