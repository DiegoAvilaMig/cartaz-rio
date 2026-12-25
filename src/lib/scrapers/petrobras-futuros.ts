import * as cheerio from 'cheerio';
import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import {
  BROWSER_HEADERS,
  buildReport,
  fetchWithTimeout,
  inferCategory,
  JSON_HEADERS,
  mapWithConcurrency,
  slugify,
  stripHtml,
  type ScraperAdapter,
} from './types';
import type { WpPostItem } from './wp-json';

// Taxonomias status-do-evento do Petrobras Futuros: 1842=encerrado, 1894=comunicado, 1895=institucional
const EXCLUDED_STATUS_IDS = new Set([1842, 1894, 1895]);

export const petrobrasFuturosScraper: ScraperAdapter = {
  id: 'petrobras-futuros',
  name: 'Petrobras Futuros',
  brand: 'petrobras',
  group: 'espacos-fixos',
  method: 'WP-JSON + HTML',
  windowDays: 120,
  async run() {
    const startedAt = Date.now();
    const endpoint = 'https://petrobrasfuturos.com.br/wp-json/wp/v2/programacao?per_page=24';

    try {
      const response = await fetchWithTimeout(endpoint, JSON_HEADERS, 12000);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} em ${endpoint}`);
      }
      const data = (await response.json()) as WpPostItem[];
      if (!Array.isArray(data)) {
        throw new Error('Resposta WP-JSON inesperada em Petrobras Futuros');
      }

      const now = new Date();
      const nowISO = now.toISOString();
      const minPubDateISO = new Date(now.getTime() - 75 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      const minEventDateISO = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      const candidates = data.filter((item) => {
        const title = stripHtml(item.title?.rendered ?? '');
        if (!title || title.length < 4) return false;
        const lower = title.toLowerCase();
        if (
          lower.includes('catálogo digital') ||
          lower.includes('leve com você') ||
          lower.includes('selecionados') ||
          lower.includes('inscrições')
        ) {
          return false;
        }
        const statusIds = Array.isArray(item['status-do-evento'])
          ? (item['status-do-evento'] as number[])
          : [];
        if (statusIds.some((id) => EXCLUDED_STATUS_IDS.has(id))) return false;
        const pubDateISO = (item.date ?? '').slice(0, 10);
        if (pubDateISO && pubDateISO < minPubDateISO) return false;
        return Boolean(item.link && item.link.startsWith('http'));
      });

      const fetched = await mapWithConcurrency(
        candidates.slice(0, 10),
        4,
        async (item): Promise<CulturalEvent | null> => {
          const title = stripHtml(item.title?.rendered ?? '');
          const pubDateISO = (item.date ?? '').slice(0, 10);
          const pubRef = pubDateISO ? new Date(`${pubDateISO}T12:00:00Z`) : now;
          const eventUrl = item.link!;

          let bodyText = '';
          try {
            const detailRes = await fetchWithTimeout(eventUrl, BROWSER_HEADERS, 9000);
            if (detailRes.ok) {
              const html = await detailRes.text();
              const $ = cheerio.load(html);
              $('header, footer, nav, script, style').remove();
              const rawMain = ($('main, article, .entry-content').first().text() || $('body').text())
                .replace(/\s+/g, ' ')
                .trim();
              // Remove o título e a data de publicação do topo da matéria para não confundir com a data do evento
              bodyText = rawMain
                .replace(title, '')
                .replace(/^\s*\d{1,2}\s+de\s+[a-zç]+\s+de\s+\d{4}\s*/i, '')
                .trim();
            }
          } catch {
            // fallback apenas ao título se a página de detalhe falhar
          }

          // Prioriza seção "Serviço" (quando presente), depois corpo da página, depois título — sempre ancorado em pubRef
          const servicoIdx = bodyText.search(/servi[çc]o|quando|temporada|em cartaz/i);
          const servicoChunk = servicoIdx >= 0 ? bodyText.slice(servicoIdx, servicoIdx + 600) : '';
          const parsed =
            parseBrazilianDateRange(servicoChunk, pubRef) ??
            parseBrazilianDateRange(bodyText.slice(0, 1600), pubRef) ??
            parseBrazilianDateRange(title, pubRef);

          if (!parsed) return null;
          const endCheck = parsed.endDate ?? parsed.startDate;
          if (endCheck < minEventDateISO) return null;

          const category = inferCategory(`${title} ${bodyText.slice(0, 400)}`, 'exposicao-cinema');
          const description =
            bodyText.slice(0, 280) ||
            'Programação oficial publicada no Petrobras Futuros – Arte e Tecnologia.';

          return {
            id: `scraper-petrobras-futuros-${item.id}-${slugify(title).slice(0, 24)}`,
            title: title.slice(0, 140),
            brand: 'petrobras',
            sponsorshipType: 'fixo',
            category,
            venueId: 'petrobras-futuros',
            venueName: 'Petrobras Futuros – Arte e Tecnologia',
            neighborhood: 'Flamengo',
            region: 'zona-sul',
            startDate: parsed.startDate,
            ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
            priceInfo: 'Gratuito ou preço popular (consulte Sympla)',
            description,
            url: eventUrl,
            sponsorshipProofUrl: eventUrl,
            tags: ['petrobras', 'futuros', 'flamengo', category],
            status: 'confirmado',
            certeza: 'confirmado',
            verifiedAt: nowISO,
            discoverySource: 'Petrobras Futuros – Arte e Tecnologia',
            discoverySources: ['Petrobras Futuros – Arte e Tecnologia'],
            sponsorshipEvidence:
              'Espaço com patrocínio fixo: Petrobras Futuros – Arte e Tecnologia (coletado no site oficial).',
            confidence: 'alta',
            source: 'scraper',
            scrapedAt: nowISO,
          };
        },
      );

      const events = fetched.filter((e): e is CulturalEvent => e !== null);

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
          checkedCount: data.length,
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
          errorMessage:
            error instanceof Error ? error.message : 'Erro ao coletar Petrobras Futuros',
        }),
      };
    }
  },
};
