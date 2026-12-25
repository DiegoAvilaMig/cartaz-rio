import { fetchGoogleNewsRss, rssItemsToEvents } from './rss-helper';
import { buildReport, type ScraperAdapter } from './types';

export const googleNewsRjScraper: ScraperAdapter = {
  id: 'google-news-rj',
  name: 'Imprensa & Portais RJ (Google News RSS)',
  brand: 'ambas',
  group: 'empresas-portais',
  method: 'RSS',
  windowDays: 210,
  async run() {
    const startedAt = Date.now();
    try {
      // Queries amplas cobrindo palcos e bairros cariocas sem exigir a frase exata "Rio de Janeiro" no título,
      // além de cobertura para portais protegidos por WAF/paywall (Riotur, Diário do Rio, Live Hoje, O Globo).
      const queries = [
        'Petrobras (patrocínio OR patrocina OR apresenta OR parceria) (show OR festival OR festa OR teatro OR exposição OR bloco OR carnaval) ("Rio de Janeiro" OR "Jockey Club" OR "Marina da Glória" OR "Circo Voador" OR "Fundição Progresso" OR "Cidade das Artes" OR Riocentro OR Copacabana OR Ipanema)',
        '("Claro Clube" OR "patrocínio da Claro" OR "apresentado pela Claro" OR "patrocinadora máster" OR "Claro Verão" OR "Teatro Claro") Claro (show OR festival OR festa OR teatro OR música OR tênis) ("Rio de Janeiro" OR "Jockey Club" OR "Marina da Glória" OR "Cidade das Artes" OR Riocentro OR Copacabana OR Ipanema)',
        '(site:riotur.rio OR site:diariodorio.com OR site:livehoje.com.br OR site:oglobo.globo.com) (Petrobras OR "Claro Clube" OR "patrocínio Claro" OR "Teatro Claro" OR "Rio Bossa Nossa") (show OR festival OR teatro OR carnaval OR exposição)',
      ];

      const batches = await Promise.allSettled(queries.map((q) => fetchGoogleNewsRss(q, 10000)));
      const okBatches = batches.filter((b) => b.status === 'fulfilled');
      if (okBatches.length === 0) {
        throw new Error('Google News RSS indisponível');
      }

      const allItems = okBatches.flatMap((b) => (b.status === 'fulfilled' ? b.value : []));

      const { events, checkedCount } = rssItemsToEvents({
        items: allItems,
        sourceId: 'google-news-rj',
        discoverySource: 'Google News RJ (Imprensa & Portais)',
        maxAgeDays: 210,
        maxItems: 18,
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
          subSourceNotes: [
            `${okBatches.length}/${queries.length} queries amplas OK (Jockey, Marina, Circo, Fundição, Cidade das Artes, Riocentro, Riotur, Diário do Rio, Live Hoje, O Globo)`,
          ],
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
          errorMessage: error instanceof Error ? error.message : 'Erro ao pesquisar Google News RJ',
        }),
      };
    }
  },
};
