import type {
  Brand,
  CulturalEvent,
  EventCategory,
  SyncSourceGroup,
  SyncSourceReport,
} from '@/types/event';

export interface RouanetProjectEntry {
  pronac: string;
  nome: string;
  normalizedTokens: string[];
  brand: Brand;
  valorCaptado: number;
  municipio: string;
}

export interface ScraperContext {
  rouanetIndex: RouanetProjectEntry[];
}

export interface ScraperResult {
  events: CulturalEvent[];
  report: SyncSourceReport;
  rouanetIndex?: RouanetProjectEntry[];
}

export interface ScraperAdapter {
  id: string;
  name: string;
  brand: Brand | 'ambas';
  group: SyncSourceGroup;
  run: (context?: ScraperContext) => Promise<ScraperResult>;
}

export const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
};

export const JSON_HEADERS: Record<string, string> = {
  'User-Agent': BROWSER_HEADERS['User-Agent'],
  Accept: 'application/json,text/plain;q=0.9,*/*;q=0.8',
  'Accept-Language': 'pt-BR,pt;q=0.9',
};

export function decodeEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&hellip;/g, '…')
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&lsquo;|&rsquo;/g, "'");
}

export function stripHtml(input: string): string {
  return decodeEntities(
    input
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

export function inferCategory(text: string, fallback: EventCategory = 'show'): EventCategory {
  const lower = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/(orquestra|sinfonic|concerto|recital|opera|ballet|bale|piano|camara)/.test(lower)) {
    return 'musica-classica';
  }
  if (/(exposicao|mostra|cinemateca|cinema|filme|galeria|museu|instalacao|acervo|biblioteca)/.test(lower)) {
    return 'exposicao-cinema';
  }
  if (/(festival|feijoada|bloco|carnaval|festa|baile|reveillon|super sabados|gastronomia|verao|bossa)/.test(lower)) {
    return 'festival';
  }
  if (/(esporte|tenis|rio open|summit|rio2c|conferencia|tecnologia|startup)/.test(lower)) {
    return 'esporte-tech';
  }
  if (/(teatro|peca|espetaculo|monologo|comedia|stand-up|standup|drama|musical|infantojuvenil|infantil|danca)/.test(lower)) {
    return 'teatro';
  }
  if (/(show|samba|roda|mpb|rock|jazz|pop|tributo|banda|canta|turne|pagode)/.test(lower)) {
    return 'show';
  }
  return fallback;
}

export function inferRegionFromText(text: string): 'centro-lapa' | 'zona-sul' | 'barra-oeste' | 'outra' {
  const lower = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/(barra|recreio|jacarepagua|riocentro|cidade das artes|farmasi arena|jeunesse)/.test(lower)) {
    return 'barra-oeste';
  }
  if (
    /(copacabana|ipanema|leblon|botafogo|flamengo|laranjeiras|gavea|jockey|lagoa|urca|humaita|catete|cosme velho|arpoador|jardim botanico)/.test(
      lower,
    )
  ) {
    return 'zona-sul';
  }
  if (/(centro|lapa|cinelandia|gloria|marina da gloria|saude|gamboa|caju|praca maua|santa teresa|maracana|tijuca|fundicao|circo voador)/.test(lower)) {
    return 'centro-lapa';
  }
  return 'outra';
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export async function fetchWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 7000,
): Promise<Response> {
  return fetch(url, {
    headers,
    signal: AbortSignal.timeout(timeoutMs),
    cache: 'no-store',
  });
}

export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await fn(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

export function buildReport(
  sourceId: string,
  sourceName: string,
  brand: Brand | 'ambas',
  group: SyncSourceGroup,
  startedAt: number,
  events: CulturalEvent[],
  errorMessage?: string,
  checkedCount?: number,
): SyncSourceReport {
  return {
    sourceId,
    sourceName,
    brand,
    group,
    status: errorMessage ? 'error' : events.length > 0 ? 'ok' : 'empty',
    ...(typeof checkedCount === 'number' ? { checkedCount } : {}),
    foundCount: events.length,
    addedCount: 0,
    ...(errorMessage ? { errorMessage } : {}),
    durationMs: Date.now() - startedAt,
  };
}
