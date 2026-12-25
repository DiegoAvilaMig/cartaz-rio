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
import { spcPetrobrasScraper } from './spc-petrobras';
import { symplaRjScraper } from './sympla-rj';
import { teatroClaroScraper } from './teatro-claro';
import { teatroPoeiraScraper } from './teatro-poeira';
import { teatroRivalScraper } from './teatro-rival';
import { theatroMunicipalScraper } from './theatro-municipal';
import type {
  RouanetProjectEntry,
  ScraperAdapter,
  ScraperContext,
  ScraperResult,
  SpcProjectEntry,
} from './types';

export const SCRAPER_ADAPTERS: ScraperAdapter[] = [
  // Bilheterias
  symplaRjScraper,
  shotgunRjScraper,
  ingressoRjScraper,
  eventimDiscoveryScraper,
  // Leis de incentivo & Editais oficiais
  salicRouanetScraper,
  spcPetrobrasScraper,
  leisIncentivoRjScraper,
  // Empresas & Portais RJ
  empresasOficiaisScraper,
  portaisCulturaisRjScraper,
  googleNewsRjScraper,
  // Espaços fixos
  teatroClaroScraper,
  teatroRivalScraper,
  petrobrasFuturosScraper,
  mamRioScraper,
  opesScraper,
  theatroMunicipalScraper,
  salaCeciliaScraper,
  teatroPoeiraScraper,
];

function collectResult(
  adapter: ScraperAdapter,
  result: PromiseSettledResult<ScraperResult>,
  scrapedEvents: CulturalEvent[],
  sources: SyncSourceReport[],
): { rouanet: RouanetProjectEntry[]; spc: SpcProjectEntry[] } {
  if (result.status === 'fulfilled') {
    scrapedEvents.push(...result.value.events);
    sources.push(result.value.report);
    return {
      rouanet: result.value.rouanetIndex ?? [],
      spc: result.value.spcIndex ?? [],
    };
  }
  sources.push({
    sourceId: adapter.id,
    sourceName: adapter.name,
    brand: adapter.brand,
    group: adapter.group,
    method: adapter.method,
    windowDays: adapter.windowDays,
    status: 'error',
    foundCount: 0,
    addedCount: 0,
    errorMessage: result.reason instanceof Error ? result.reason.message : 'Falha inesperada',
    durationMs: 0,
  });
  return { rouanet: [], spc: [] };
}

export async function runAllScrapers(): Promise<{
  scrapedEvents: CulturalEvent[];
  sources: SyncSourceReport[];
}> {
  const scrapedEvents: CulturalEvent[] = [];
  const sources: SyncSourceReport[] = [];

  // Fase 1: consulta oficial SALIC (Lei Rouanet) + Seleção Petrobras Cultural 2026 (PDF)
  // para construir os índices oficiais de cruzamento antes de varrer bilheterias e portais.
  const phase1Adapters = [salicRouanetScraper, spcPetrobrasScraper];
  const phase1Settled = await Promise.allSettled(phase1Adapters.map((a) => a.run()));
  let rouanetIndex: RouanetProjectEntry[] = [];
  let spcIndex: SpcProjectEntry[] = [];

  phase1Settled.forEach((res, idx) => {
    const collected = collectResult(phase1Adapters[idx], res, scrapedEvents, sources);
    rouanetIndex = rouanetIndex.concat(collected.rouanet);
    spcIndex = spcIndex.concat(collected.spc);
  });

  // Fase 2: todas as bilheterias, leis estaduais/municipais, canais oficiais, portais RJ e espaços fixos em paralelo
  const context: ScraperContext = { rouanetIndex, spcIndex };
  const phase1Ids = new Set(phase1Adapters.map((a) => a.id));
  const phase2Adapters = SCRAPER_ADAPTERS.filter((a) => !phase1Ids.has(a.id));
  const phase2Settled = await Promise.allSettled(phase2Adapters.map((a) => a.run(context)));

  phase2Settled.forEach((res, idx) => {
    collectResult(phase2Adapters[idx], res, scrapedEvents, sources);
  });

  // Ordena o relatório na ordem canônica dos grupos
  const orderIndex = new Map(SCRAPER_ADAPTERS.map((a, i) => [a.id, i]));
  sources.sort((a, b) => (orderIndex.get(a.sourceId) ?? 99) - (orderIndex.get(b.sourceId) ?? 99));

  return { scrapedEvents, sources };
}
