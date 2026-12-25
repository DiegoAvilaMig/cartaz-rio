import type { CulturalEvent, SyncSourceReport } from '@/types/event';
import { empresasOficiaisScraper } from './empresas-oficiais';
import { eventimDiscoveryScraper } from './eventim-discovery';
import { googleNewsRjScraper } from './google-news-rj';
import { ingressoRjScraper } from './ingresso-rj';
import { leisIncentivoRjScraper } from './leis-incentivo-rj';
import { mamRioScraper } from './mam-rio';
import { opesScraper } from './opes';
import { petrobrasFuturosScraper } from './petrobras-futuros';
import { portaisCulturaisRjScraper } from './portais-culturais-rj';
import { salaCeciliaScraper } from './sala-cecilia';
import { salicRouanetScraper } from './salic-rouanet';
import { shotgunRjScraper } from './shotgun-rj';
import { symplaRjScraper } from './sympla-rj';
import { teatroClaroScraper } from './teatro-claro';
import { teatroPoeiraScraper } from './teatro-poeira';
import { teatroRivalScraper } from './teatro-rival';
import { theatroMunicipalScraper } from './theatro-municipal';
import type { RouanetProjectEntry, ScraperAdapter, ScraperContext } from './types';

export const SCRAPER_ADAPTERS: ScraperAdapter[] = [
  // Bilheterias
  symplaRjScraper,
  shotgunRjScraper,
  ingressoRjScraper,
  eventimDiscoveryScraper,
  // Leis de incentivo
  salicRouanetScraper,
  leisIncentivoRjScraper,
  // Empresas & portais
  empresasOficiaisScraper,
  googleNewsRjScraper,
  portaisCulturaisRjScraper,
  // Espaços fixos
  teatroClaroScraper,
  petrobrasFuturosScraper,
  mamRioScraper,
  teatroRivalScraper,
  salaCeciliaScraper,
  theatroMunicipalScraper,
  teatroPoeiraScraper,
  opesScraper,
];

function collectResult(
  adapter: ScraperAdapter,
  result: PromiseSettledResult<{
    events: CulturalEvent[];
    report: SyncSourceReport;
    rouanetIndex?: RouanetProjectEntry[];
  }>,
  scrapedEvents: CulturalEvent[],
  sources: SyncSourceReport[],
): RouanetProjectEntry[] {
  if (result.status === 'fulfilled') {
    scrapedEvents.push(...result.value.events);
    sources.push(result.value.report);
    return result.value.rouanetIndex ?? [];
  }
  sources.push({
    sourceId: adapter.id,
    sourceName: adapter.name,
    brand: adapter.brand,
    group: adapter.group,
    status: 'error',
    foundCount: 0,
    addedCount: 0,
    errorMessage: result.reason instanceof Error ? result.reason.message : 'Falha inesperada',
    durationMs: 0,
  });
  return [];
}

export async function runAllScrapers(): Promise<{
  scrapedEvents: CulturalEvent[];
  sources: SyncSourceReport[];
}> {
  const scrapedEvents: CulturalEvent[] = [];
  const sources: SyncSourceReport[] = [];

  // Fase 1: consulta oficial SALIC (Lei Rouanet) para montar o índice de cruzamento
  const phase1Adapters = [salicRouanetScraper];
  const phase1Settled = await Promise.allSettled(phase1Adapters.map((a) => a.run()));
  let rouanetIndex: RouanetProjectEntry[] = [];
  phase1Settled.forEach((res, idx) => {
    rouanetIndex = rouanetIndex.concat(collectResult(phase1Adapters[idx], res, scrapedEvents, sources));
  });

  // Fase 2: bilheterias, leis estaduais/municipais, sites das empresas, portais e espaços fixos em paralelo
  const context: ScraperContext = { rouanetIndex };
  const phase2Adapters = SCRAPER_ADAPTERS.filter((a) => a.id !== salicRouanetScraper.id);
  const phase2Settled = await Promise.allSettled(phase2Adapters.map((a) => a.run(context)));

  phase2Settled.forEach((res, idx) => {
    collectResult(phase2Adapters[idx], res, scrapedEvents, sources);
  });

  // Ordena o relatório na ordem canônica dos grupos
  const orderIndex = new Map(SCRAPER_ADAPTERS.map((a, i) => [a.id, i]));
  sources.sort((a, b) => (orderIndex.get(a.sourceId) ?? 99) - (orderIndex.get(b.sourceId) ?? 99));

  return { scrapedEvents, sources };
}
