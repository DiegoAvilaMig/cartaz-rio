import type {
  Brand,
  CulturalEvent,
  EventCategory,
  SyncSourceGroup,
  SyncSourceReport,
  SyncSourceStatus,
} from '@/types/event';

export interface RouanetProjectEntry {
  pronac: string;
  nome: string;
  coreName: string;
  normalizedTokens: string[];
  brand: Brand;
  valorCaptado: number;
  municipio: string;
  dataInicio?: string;
  dataTermino?: string;
  dataRecibo?: string;
  doador?: string;
}

export interface SpcProjectEntry {
  id: string;
  title: string;
  proponente: string;
  coreName: string;
  normalizedTokens: string[];
  modality: string;
  segmento: string;
  proofUrl: string;
}

export interface ScraperContext {
  rouanetIndex: RouanetProjectEntry[];
  spcIndex: SpcProjectEntry[];
}

export interface ScraperResult {
  events: CulturalEvent[];
  report: SyncSourceReport;
  rouanetIndex?: RouanetProjectEntry[];
  spcIndex?: SpcProjectEntry[];
}

export interface ScraperAdapter {
  id: string;
  name: string;
  brand: Brand | 'ambas';
  group: SyncSourceGroup;
  method: string;
  windowDays: number;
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
  if (/(exposicao|mostra|cinemateca|cinema|filme|galeria|museu|instalacao|acervo|biblioteca|literat)/.test(lower)) {
    return 'exposicao-cinema';
  }
  if (/(festival|feijoada|bloco|carnaval|festa|baile|reveillon|super sabados|gastronomia|verao|bossa)/.test(lower)) {
    return 'festival';
  }
  if (/(esporte|tenis|rio open|summit|rio2c|conferencia|tecnologia|startup|hacktudo|games?)/.test(lower)) {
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
    /(copacabana|ipanema|leblon|botafogo|flamengo|laranjeiras|gavea|jockey|lagoa|urca|humaita|catete|cosme velho|arpoador|jardim botanico|vidigal)/.test(
      lower,
    )
  ) {
    return 'zona-sul';
  }
  if (/(centro|lapa|cinelandia|gloria|marina da gloria|saude|gamboa|caju|praca maua|santa teresa|maracana|tijuca|fundicao|circo voador|oswaldo cruz|madureira)/.test(lower)) {
    return 'centro-lapa';
  }
  return 'outra';
}

export function inferVenueAndNeighborhoodFromText(text: string): {
  venueName: string;
  neighborhood: string;
  region: 'centro-lapa' | 'zona-sul' | 'barra-oeste' | 'outra';
} {
  const lower = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const knownVenues: Array<{ re: RegExp; venueName: string; neighborhood: string; region: 'centro-lapa' | 'zona-sul' | 'barra-oeste' }> = [
    { re: /\bjockey club\b|\bhipodromo da gavea\b/, venueName: 'Jockey Club Brasileiro', neighborhood: 'Gávea', region: 'zona-sul' },
    { re: /\bmarina da gloria\b/, venueName: 'Marina da Glória', neighborhood: 'Glória', region: 'centro-lapa' },
    { re: /\bfundicao progresso\b/, venueName: 'Fundição Progresso', neighborhood: 'Lapa', region: 'centro-lapa' },
    { re: /\bcirco voador\b/, venueName: 'Circo Voador', neighborhood: 'Lapa', region: 'centro-lapa' },
    { re: /\bcidade das artes\b/, venueName: 'Cidade das Artes', neighborhood: 'Barra da Tijuca', region: 'barra-oeste' },
    { re: /\briocentro\b/, venueName: 'Riocentro', neighborhood: 'Barra da Tijuca', region: 'barra-oeste' },
    { re: /\bvivo rio\b/, venueName: 'Vivo Rio', neighborhood: 'Parque do Flamengo', region: 'zona-sul' },
    { re: /\bfarmasi arena\b/, venueName: 'Farmasi Arena', neighborhood: 'Barra da Tijuca', region: 'barra-oeste' },
    { re: /\bqualistage\b/, venueName: 'Qualistage', neighborhood: 'Barra da Tijuca', region: 'barra-oeste' },
    { re: /\bmuseu do amanha\b/, venueName: 'Museu do Amanhã', neighborhood: 'Praça Mauá (Centro)', region: 'centro-lapa' },
    { re: /\bmaracana\b/, venueName: 'Estádio do Maracanã', neighborhood: 'Maracanã', region: 'centro-lapa' },
    { re: /\bmis\s+(?:de\s+)?copacabana\b|\bmuseu da imagem e do som\b/, venueName: 'MIS Copacabana', neighborhood: 'Copacabana', region: 'zona-sul' },
    { re: /\bpraia de copacabana\b/, venueName: 'Praia de Copacabana', neighborhood: 'Copacabana', region: 'zona-sul' },
    { re: /\bpraia de ipanema\b/, venueName: 'Praia de Ipanema', neighborhood: 'Ipanema', region: 'zona-sul' },
    { re: /\bccbb\b/, venueName: 'CCBB Rio de Janeiro', neighborhood: 'Centro', region: 'centro-lapa' },
    { re: /\bvidigal\b|\bnos do morro\b/, venueName: 'Vidigal / Rio de Janeiro', neighborhood: 'Vidigal', region: 'zona-sul' },
    { re: /\boswaldo cruz\b|\btrem do samba\b/, venueName: 'Central do Brasil / Oswaldo Cruz', neighborhood: 'Centro / Oswaldo Cruz', region: 'centro-lapa' },
  ];

  for (const v of knownVenues) {
    if (v.re.test(lower)) {
      return { venueName: v.venueName, neighborhood: v.neighborhood, region: v.region };
    }
  }

  const knownNeighborhoods: Array<{ re: RegExp; neighborhood: string; region: 'centro-lapa' | 'zona-sul' | 'barra-oeste' }> = [
    { re: /\bcopacabana\b/, neighborhood: 'Copacabana', region: 'zona-sul' },
    { re: /\bipanema\b/, neighborhood: 'Ipanema', region: 'zona-sul' },
    { re: /\bleblon\b/, neighborhood: 'Leblon', region: 'zona-sul' },
    { re: /\bgavea\b/, neighborhood: 'Gávea', region: 'zona-sul' },
    { re: /\bbotafogo\b/, neighborhood: 'Botafogo', region: 'zona-sul' },
    { re: /\bflamengo\b/, neighborhood: 'Flamengo', region: 'zona-sul' },
    { re: /\blagoa\b/, neighborhood: 'Lagoa', region: 'zona-sul' },
    { re: /\blapa\b/, neighborhood: 'Lapa', region: 'centro-lapa' },
    { re: /\bcinelandia\b/, neighborhood: 'Centro (Cinelândia)', region: 'centro-lapa' },
    { re: /\bsanta teresa\b/, neighborhood: 'Santa Teresa', region: 'centro-lapa' },
    { re: /\bbarra da tijuca\b/, neighborhood: 'Barra da Tijuca', region: 'barra-oeste' },
  ];

  for (const n of knownNeighborhoods) {
    if (n.re.test(lower)) {
      return { venueName: 'Rio de Janeiro', neighborhood: n.neighborhood, region: n.region };
    }
  }

  const region = inferRegionFromText(text);
  return {
    venueName: 'Rio de Janeiro',
    neighborhood:
      region === 'zona-sul'
        ? 'Zona Sul'
        : region === 'barra-oeste'
          ? 'Barra da Tijuca'
          : 'Centro / Rio de Janeiro',
    region: region === 'outra' ? 'centro-lapa' : region,
  };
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

export function detectWafBlock(status: number, bodySnippet = ''): string | null {
  const lower = bodySnippet.toLowerCase();
  if (status === 429 && lower.includes('vercel security checkpoint')) {
    return 'Bloqueado por Vercel Security Checkpoint (HTTP 429)';
  }
  if (status === 429) {
    return 'Rate limit / bloqueio temporário (HTTP 429)';
  }
  if (
    status === 403 &&
    (lower.includes('cloudflare') ||
      lower.includes('just a moment') ||
      lower.includes('cf-challenge') ||
      lower.includes('attention required'))
  ) {
    return 'Bloqueado por Cloudflare WAF (HTTP 403)';
  }
  if (status === 403) {
    return 'Acesso bloqueado pelo servidor / geo-bloqueio (HTTP 403)';
  }
  return null;
}

export async function fetchWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 12000,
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

export interface BuildReportOptions {
  sourceId: string;
  sourceName: string;
  brand: Brand | 'ambas';
  group: SyncSourceGroup;
  startedAt: number;
  events: CulturalEvent[];
  method?: string;
  windowDays?: number;
  statusOverride?: SyncSourceStatus;
  httpStatus?: number;
  errorMessage?: string;
  checkedCount?: number;
  subSourceNotes?: string[];
}

export function buildReport(
  sourceIdOrOptions: string | BuildReportOptions,
  sourceName?: string,
  brand?: Brand | 'ambas',
  group?: SyncSourceGroup,
  startedAt?: number,
  events?: CulturalEvent[],
  errorMessage?: string,
  checkedCount?: number,
): SyncSourceReport {
  if (typeof sourceIdOrOptions === 'object') {
    const o = sourceIdOrOptions;
    const status: SyncSourceStatus =
      o.statusOverride ??
      (o.errorMessage ? 'error' : o.events.length > 0 ? 'ok' : 'empty');
    return {
      sourceId: o.sourceId,
      sourceName: o.sourceName,
      brand: o.brand,
      group: o.group,
      status,
      ...(o.method ? { method: o.method } : {}),
      ...(typeof o.windowDays === 'number' ? { windowDays: o.windowDays } : {}),
      ...(typeof o.httpStatus === 'number' ? { httpStatus: o.httpStatus } : {}),
      ...(typeof o.checkedCount === 'number' ? { checkedCount: o.checkedCount } : {}),
      foundCount: o.events.length,
      addedCount: 0,
      ...(o.errorMessage ? { errorMessage: o.errorMessage } : {}),
      ...(o.subSourceNotes && o.subSourceNotes.length > 0
        ? { subSourceNotes: o.subSourceNotes }
        : {}),
      durationMs: Date.now() - o.startedAt,
    };
  }

  const evList = events ?? [];
  return {
    sourceId: sourceIdOrOptions,
    sourceName: sourceName ?? sourceIdOrOptions,
    brand: brand ?? 'ambas',
    group: group ?? 'espacos-fixos',
    status: errorMessage ? 'error' : evList.length > 0 ? 'ok' : 'empty',
    ...(typeof checkedCount === 'number' ? { checkedCount } : {}),
    foundCount: evList.length,
    addedCount: 0,
    ...(errorMessage ? { errorMessage } : {}),
    durationMs: Date.now() - (startedAt ?? Date.now()),
  };
}
