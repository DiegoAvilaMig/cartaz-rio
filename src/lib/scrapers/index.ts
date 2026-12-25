import type { CulturalEvent, SyncSourceReport } from '@/types/event';
import { mamRioScraper } from './mam-rio';
import { opesScraper } from './opes';
import { petrobrasFuturosScraper } from './petrobras-futuros';
import { salaCeciliaScraper } from './sala-cecilia';
import { teatroClaroScraper } from './teatro-claro';
import { teatroPoeiraScraper } from './teatro-poeira';
import { teatroRivalScraper } from './teatro-rival';
import { theatroMunicipalScraper } from './theatro-municipal';
import type { ScraperAdapter } from './types';

export const SCRAPER_ADAPTERS: ScraperAdapter[] = [
  petrobrasFuturosScraper,
  mamRioScraper,
  teatroRivalScraper,
  salaCeciliaScraper,
  theatroMunicipalScraper,
  teatroPoeiraScraper,
  teatroClaroScraper,
  opesScraper,
];

export async function runAllScrapers(): Promise<{
  scrapedEvents: CulturalEvent[];
  sources: SyncSourceReport[];
}> {
  const settled = await Promise.allSettled(SCRAPER_ADAPTERS.map((adapter) => adapter.run()));

  const scrapedEvents: CulturalEvent[] = [];
  const sources: SyncSourceReport[] = [];

  settled.forEach((result, idx) => {
    const adapter = SCRAPER_ADAPTERS[idx];
    if (result.status === 'fulfilled') {
      scrapedEvents.push(...result.value.events);
      sources.push(result.value.report);
    } else {
      sources.push({
        sourceId: adapter.id,
        sourceName: adapter.name,
        brand: adapter.brand,
        status: 'error',
        foundCount: 0,
        addedCount: 0,
        errorMessage: result.reason instanceof Error ? result.reason.message : 'Falha inesperada',
        durationMs: 0,
      });
    }
  });

  return { scrapedEvents, sources };
}
