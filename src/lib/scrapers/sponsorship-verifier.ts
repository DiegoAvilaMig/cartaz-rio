import { SEED_VENUES } from '@/data/seed-venues';
import type { Brand, Venue } from '@/types/event';
import {
  decodeEntities,
  fetchWithTimeout,
  JSON_HEADERS,
  type RouanetProjectEntry,
} from './types';

export interface SponsorshipMatch {
  brand: Brand;
  evidence: string;
  confidence: 'alta' | 'media';
  venue?: Venue;
  pronac?: string;
}

const STOPWORDS = new Set([
  'para',
  'com',
  'sem',
  'por',
  'das',
  'dos',
  'uma',
  'uns',
  'umas',
  'que',
  'sobre',
  'entre',
  'show',
  'evento',
  'festival',
  'teatro',
  'edicao',
  'ano',
  'anos',
  'rio',
  'janeiro',
  'brasil',
  'brasileiro',
  'brasileira',
  'arte',
  'cultura',
  'cultural',
  'projeto',
  'temporada',
  'especial',
  'apresenta',
  'recebe',
  'leva',
  'chega',
  '2025',
  '2026',
  '2027',
  '2028',
]);

export function normalizeForMatch(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractSignificantTokens(input: string): string[] {
  const norm = normalizeForMatch(input).replace(/[^a-z0-9\s]/g, ' ');
  return Array.from(
    new Set(
      norm
        .split(' ')
        .map((t) => t.trim())
        .filter((t) => t.length >= 4 && !STOPWORDS.has(t)),
    ),
  );
}

/**
 * Detecta vínculo explícito de patrocínio com Petrobras ou Claro.
 * Anti-falso-positivo crítico: nunca aceita a palavra comum "claro" isolada.
 */
export function detectBrandSponsorshipInText(rawText: string): SponsorshipMatch | null {
  if (!rawText) return null;
  const text = normalizeForMatch(rawText);

  // 1) Petrobras — nome próprio inequívoco
  const petrobrasRules: Array<{ regex: RegExp; evidence: string; confidence: 'alta' | 'media' }> = [
    {
      regex: /\b(teatro rival petrobras|petrobras futuros|mam petrobras|orquestra petrobras|selecao petrobras cultural|petrobras cultural)\b/,
      evidence: 'Menção oficial ao programa ou espaço Petrobras',
      confidence: 'alta',
    },
    {
      regex: /\bpetrobras\b.{0,45}\b(patrocin\w*|apresenta\w*|realiza\w*|parceria|apoio|incentivo|cultural|edital)\b/,
      evidence: 'Patrocínio ou apoio Petrobras mencionado no texto',
      confidence: 'alta',
    },
    {
      regex: /\b(patrocin\w*|apresenta\w*|apoio|oferecimento|parceria|incentivo)\b.{0,45}\bpetrobras\b/,
      evidence: 'Petrobras citada como patrocinadora/apoiadora',
      confidence: 'alta',
    },
    {
      regex: /\b(petrobras|petroleo brasileiro)\b/,
      evidence: 'Vínculo com a marca Petrobras identificado no evento',
      confidence: 'media',
    },
  ];

  for (const rule of petrobrasRules) {
    if (rule.regex.test(text)) {
      return {
        brand: 'petrobras',
        evidence: rule.evidence,
        confidence: rule.confidence,
      };
    }
  }

  // 2) Claro — exige contexto estrito de marca/patrocínio
  const claroRules: Array<{ regex: RegExp; evidence: string; confidence: 'alta' | 'media' }> = [
    {
      regex: /\bteatro claro\b/,
      evidence: 'Evento associado ao Teatro Claro MAIS RJ',
      confidence: 'alta',
    },
    {
      regex: /\bclaro\s+(clube|club|multi|musica|verao|mais|empresas|brasil|pay|tv)\b/,
      evidence: 'Benefício ou plataforma oficial da marca Claro',
      confidence: 'alta',
    },
    {
      regex: /\b(patrocin\w*|apresenta\w*|oferecimento|parceria|desconto\w*|pre-venda|clientes?\s+da|beneficio\w*)\b[^.]{0,45}\bclaro\b/,
      evidence: 'Claro citada em contexto de patrocínio, pré-venda ou desconto',
      confidence: 'alta',
    },
    {
      regex: /\bclaro\b[^.]{0,35}\b(patrocinadora|patrocina|patrocinio|apresenta|pre-venda|desconto\w*|master|oficial)\b/,
      evidence: 'Claro citada como patrocinadora ou parceira oficial',
      confidence: 'alta',
    },
    {
      regex: /\bclaro\s*s\.?\s*a\.?\b/,
      evidence: 'Claro S.A. mencionada oficialmente',
      confidence: 'alta',
    },
  ];

  for (const rule of claroRules) {
    if (rule.regex.test(text)) {
      return {
        brand: 'claro',
        evidence: rule.evidence,
        confidence: rule.confidence,
      };
    }
  }

  return null;
}

const VENUE_ALIASES: Array<{ venueId: string; patterns: RegExp[] }> = [
  { venueId: 'teatro-claro-rj', patterns: [/\bteatro claro\b/, /\bclaro mais rj\b/] },
  { venueId: 'teatro-rival', patterns: [/\bteatro rival\b/, /\brival petrobras\b/] },
  { venueId: 'petrobras-futuros', patterns: [/\bpetrobras futuros\b/, /\boi futuro\b/, /\bmusehum\b/] },
  { venueId: 'theatro-municipal', patterns: [/\btheatro municipal\b/, /\bteatro municipal do rio\b/] },
  { venueId: 'sala-cecilia-meireles', patterns: [/\bsala cecilia meireles\b/] },
  { venueId: 'teatro-poeira', patterns: [/\bteatro poeira\b/, /\bpoeirinha\b/] },
  { venueId: 'mam-rio', patterns: [/\bmam rio\b/, /\bmuseu de arte moderna do rio\b/, /\bcinemateca do mam\b/] },
  { venueId: 'orquestra-petrobras', patterns: [/\borquestra petrobras\b/, /\bopes\b/] },
];

export function matchFixedVenue(rawText: string): Venue | null {
  const text = normalizeForMatch(rawText);
  for (const entry of VENUE_ALIASES) {
    if (entry.patterns.some((re) => re.test(text))) {
      return SEED_VENUES.find((v) => v.id === entry.venueId) ?? null;
    }
  }
  return null;
}

/**
 * Cruza o título de um evento descoberto em bilheterias com projetos captados na Lei Rouanet (SALIC).
 */
export function matchRouanetProject(
  title: string,
  rouanetIndex: RouanetProjectEntry[],
): RouanetProjectEntry | null {
  if (!rouanetIndex.length) return null;
  const normTitle = normalizeForMatch(title);
  const titleTokens = extractSignificantTokens(title);
  if (titleTokens.length < 2) return null;

  for (const project of rouanetIndex) {
    const normProject = normalizeForMatch(project.nome);
    if (normProject.length >= 12 && (normTitle.includes(normProject) || normProject.includes(normTitle))) {
      return project;
    }

    if (project.normalizedTokens.length >= 3) {
      let overlap = 0;
      for (const tok of titleTokens) {
        if (project.normalizedTokens.includes(tok)) overlap += 1;
      }
      if (overlap >= 3) {
        return project;
      }
    }
  }

  return null;
}

/**
 * Verifica se o texto pertence à cidade do Rio de Janeiro (capital), evitando eventos de outros estados/cidades.
 */
export function isRioDeJaneiroEvent(rawText: string): boolean {
  const text = normalizeForMatch(rawText);

  const explicitReject =
    /\b(sao paulo|parintins|belo horizonte|salvador|recife|curitiba|porto alegre|fortaleza|brasilia|florianopolis|belem|manaus|goiania|campinas|rio das ostras|buzios|petropolis|niteroi|campos dos goytacazes|volta redonda|cabo frio|angra dos reis)\b/;

  const explicitRioCapital =
    /\b(rio de janeiro|copacabana|ipanema|leblon|botafogo|flamengo|lapa|cinelandia|gloria|marina da gloria|jockey club|gavea|lagoa|barra da tijuca|cidade das artes|riocentro|maracana|fundicao progresso|circo voador|vivo rio|farmasi arena|praca maua|museu do amanha|theatro municipal|sala cecilia meireles|teatro rival|teatro poeira|teatro claro|petrobras futuros|mam rio|santa teresa|tijuca|urca|gamboa|saude)\b/;

  if (!explicitRioCapital.test(text)) return false;

  // Se menciona explicitamente outra cidade mas NÃO menciona bairros/casas específicas da capital, descarta
  if (
    explicitReject.test(text) &&
    !/\b(rio de janeiro|copacabana|ipanema|botafogo|flamengo|lapa|cinelandia|marina da gloria|jockey club|barra da tijuca|cidade das artes|riocentro|theatro municipal|sala cecilia meireles|teatro rival|teatro poeira|teatro claro|petrobras futuros|mam rio)\b/.test(
      text,
    )
  ) {
    return false;
  }

  return true;
}

/**
 * Consulta secundária via Google News RSS para confirmar patrocínio quando o evento da bilheteria não cita a marca na própria página.
 */
export async function verifySponsorshipViaWebNews(
  eventTitle: string,
): Promise<SponsorshipMatch | null> {
  const cleanTitle = eventTitle
    .replace(/[–—|·•].*$/, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);

  if (cleanTitle.length < 5) return null;

  const query = `"${cleanTitle}" ("Petrobras" OR "Claro Clube" OR "patrocínio Claro" OR "apresentado pela Claro") "Rio de Janeiro"`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;

  try {
    const res = await fetchWithTimeout(url, { ...JSON_HEADERS, Accept: 'application/xml,text/xml' }, 5000);
    if (!res.ok) return null;
    const xml = await res.text();
    const itemRegex = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>[\s\S]*?<\/item>/g;
    const titleTokens = extractSignificantTokens(cleanTitle).slice(0, 3);
    if (titleTokens.length === 0) return null;

    const minTs = Date.now() - 210 * 24 * 60 * 60 * 1000;
    let match: RegExpExecArray | null;
    while ((match = itemRegex.exec(xml)) !== null) {
      const headline = decodeEntities(match[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim());
      const pubTs = Date.parse(match[2].trim());
      if (!Number.isNaN(pubTs) && pubTs < minTs) continue;

      const normHeadline = normalizeForMatch(headline);
      const containsTitle = titleTokens.every((tok) => normHeadline.includes(tok));
      if (!containsTitle) continue;

      const brandHit = detectBrandSponsorshipInText(headline);
      if (brandHit) {
        return {
          brand: brandHit.brand,
          evidence: `Confirmado em notícia: "${headline.slice(0, 120)}"`,
          confidence: 'media',
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function verifyEventSponsorship(options: {
  title: string;
  venueName?: string;
  description?: string;
  rouanetIndex?: RouanetProjectEntry[];
  allowWebLookup?: boolean;
}): Promise<SponsorshipMatch | null> {
  const combined = `${options.title} ${options.venueName ?? ''} ${options.description ?? ''}`;

  // 1) Match em espaço fixo patrocinado
  const fixedVenue = matchFixedVenue(`${options.venueName ?? ''} ${options.title}`);
  if (fixedVenue) {
    return {
      brand: fixedVenue.brand,
      evidence: `Espaço com patrocínio fixo: ${fixedVenue.name}`,
      confidence: 'alta',
      venue: fixedVenue,
    };
  }

  // 2) Match textual explícito no evento
  const textMatch = detectBrandSponsorshipInText(combined);
  if (textMatch) {
    return textMatch;
  }

  // 3) Match no índice oficial da Lei Rouanet (SALIC)
  if (options.rouanetIndex && options.rouanetIndex.length > 0) {
    const rouanet = matchRouanetProject(options.title, options.rouanetIndex);
    if (rouanet) {
      return {
        brand: rouanet.brand,
        evidence: `Projeto captado na Lei Rouanet (PRONAC ${rouanet.pronac}): ${rouanet.nome}`,
        confidence: 'alta',
        pronac: rouanet.pronac,
      };
    }
  }

  // 4) Verificação web cruzada (orçamento controlado pelo caller)
  if (options.allowWebLookup) {
    return verifySponsorshipViaWebNews(options.title);
  }

  return null;
}
