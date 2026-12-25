import { buildReport, type ScraperAdapter } from './types';
import { scrapeWpJson } from './wp-json';

export const mamRioScraper: ScraperAdapter = {
  id: 'mam-rio',
  name: 'MAM Rio – Espaço Petrobras',
  brand: 'petrobras',
  group: 'espacos-fixos',
  method: 'WP-JSON',
  windowDays: 120,
  async run() {
    const startedAt = Date.now();
    try {
      const { events, checkedCount } = await scrapeWpJson({
        sourceId: 'mam-rio',
        endpoint: 'https://mam.rio/wp-json/wp/v2/posts?per_page=30',
        venueId: 'mam-rio',
        venueName: 'MAM Rio – Espaço Petrobras',
        brand: 'petrobras',
        neighborhood: 'Parque do Flamengo',
        region: 'zona-sul',
        defaultCategory: 'exposicao-cinema',
        defaultPriceInfo: 'Consulte programação oficial (há atrações gratuitas)',
        baseTags: ['petrobras', 'mam', 'flamengo'],
        filterItem: (item, title, text) => {
          const link = item.link ?? '';
          if (!link.includes('/programacao/')) return false;
          if (/^\d{4}$/.test(title.trim())) return false;
          const lower = `${title} ${text}`
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
          if (/(edital|licitacao|vaga|chamada de pessoal|relatorio anual|residencias)/.test(lower)) {
            return false;
          }
          if (lower.includes('<div') || lower.includes('ultp-block')) return false;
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
          errorMessage: error instanceof Error ? error.message : 'Erro ao coletar MAM Rio',
        }),
      };
    }
  },
};
