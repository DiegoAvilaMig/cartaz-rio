import { fetchGoogleNewsRss, rssItemsToEvents } from './rss-helper';
import {
  BROWSER_HEADERS,
  buildReport,
  fetchWithTimeout,
  type ScraperAdapter,
} from './types';

export const empresasOficiaisScraper: ScraperAdapter = {
  id: 'empresas-oficiais',
  name: 'Canais Oficiais Petrobras & Claro',
  brand: 'ambas',
  group: 'empresas-portais',
  method: 'HTML + RSS',
  windowDays: 240,
  async run() {
    const startedAt = Date.now();
    const notes: string[] = [];

    try {
      const queries = [
        '(site:petrobras.com.br OR site:agencia.petrobras.com.br) (cultural OR festival OR show OR teatro OR exposição OR música OR "Rio de Janeiro" OR "Jockey" OR "Flamengo")',
        '(site:claro.com.br OR site:institutoclaro.org.br OR site:imprensa.claro.com.br) (show OR festival OR teatro OR evento OR música OR "Claro Clube" OR "Claro Verão" OR "Rio de Janeiro" OR "Copacabana" OR "Ipanema")',
        '("Agência Petrobras" OR "Petrobras Cultural" OR "Claro Música" OR "Claro Clube" OR "Instituto Claro") (show OR festival OR teatro OR exposição OR música) (Rio OR Copacabana OR Ipanema OR Jockey OR Flamengo OR Lapa)',
      ];

      const [batches, directChecks] = await Promise.all([
        Promise.allSettled(queries.map((q) => fetchGoogleNewsRss(q, 10000))),
        Promise.allSettled([
          fetchWithTimeout('https://petrobras.com.br/cultural', BROWSER_HEADERS, 9000).then(
            (r) => ({ name: 'Petrobras Cultural', status: r.status }),
          ),
          fetchWithTimeout('https://agencia.petrobras.com.br/', BROWSER_HEADERS, 9000).then(
            (r) => ({ name: 'Agência Petrobras', status: r.status }),
          ),
          fetchWithTimeout('https://claro.com.br/claro-clube', BROWSER_HEADERS, 9000).then(
            (r) => ({ name: 'Claro Clube', status: r.status }),
          ),
        ]),
      ]);

      for (const chk of directChecks) {
        if (chk.status === 'fulfilled') {
          notes.push(`${chk.value.name}: HTTP ${chk.value.status}`);
        }
      }

      const okBatches = batches.filter((b) => b.status === 'fulfilled');
      const allItems = okBatches.flatMap((b) => (b.status === 'fulfilled' ? b.value : []));

      const { events, checkedCount } = rssItemsToEvents({
        items: allItems,
        sourceId: 'empresas-oficiais',
        discoverySource: 'Canal oficial Claro / Petrobras',
        maxAgeDays: 240,
        maxItems: 14,
        requireRio: true,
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
          errorMessage: error instanceof Error ? error.message : 'Erro nos canais oficiais das empresas',
        }),
      };
    }
  },
};
