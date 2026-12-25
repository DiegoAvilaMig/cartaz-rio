import { SEED_VENUES } from '@/data/seed-venues';
import type { Brand, EventCertainty, Venue } from '@/types/event';
import {
  BROWSER_HEADERS,
  decodeEntities,
  fetchWithTimeout,
  JSON_HEADERS,
  stripHtml,
  type RouanetProjectEntry,
  type SpcProjectEntry,
} from './types';

export interface SponsorshipMatch {
  brand: Brand;
  evidence: string;
  confidence: 'alta' | 'media';
  certeza: EventCertainty;
  proofUrl?: string;
  ticketUrl?: string;
  venue?: Venue;
  pronac?: string;
  corroboratingSources?: string[];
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
  'plano',
  'anual',
  'bianual',
  'plurianual',
  'circuito',
  'circulacao',
  'atividades',
  'manutencao',
  'programa',
  'mostra',
  'feira',
  'festa',
  'musica',
  'cinema',
  'danca',
  '2023',
  '2024',
  '2025',
  '2026',
  '2027',
  '2028',
  '2029',
]);

const GENERIC_CORE_WORDS = new Set([
  'festival',
  'carnaval',
  'musica',
  'teatro',
  'cinema',
  'cultura',
  'cultural',
  'reveillon',
  'verao',
  'projeto',
  'mostra',
  'circuito',
  'museu',
  'orquestra',
  'brasil',
  'encontro',
  'espaco',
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
 * Extrai o núcleo distintivo do nome de um projeto/festival removendo anos e rótulos genéricos.
 * Ex.: "CasaBloco 2026" -> "casabloco"; "HACKTUDO 2026 - Festival de Cultura Digital" -> "hacktudo".
 */
export function extractProjectCoreName(projectName: string): string {
  const beforeDash = projectName.split(/\s+[-–—:|]\s+/)[0] ?? projectName;
  const cleaned = normalizeForMatch(beforeDash)
    .replace(/\b20\d{2}\b/g, '')
    .replace(/\b\d+[ªºa]?\s*edicao\b/g, '')
    .replace(/\b(plano anual|plano plurianual|plano bianual|temporada|festival)\b/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Detecta vínculo explícito de patrocínio com Petrobras ou Claro.
 * Anti-falso-positivo crítico: nunca aceita a palavra comum "claro" isolada.
 */
export function detectBrandSponsorshipInText(rawText: string): {
  brand: Brand;
  evidence: string;
  confidence: 'alta' | 'media';
} | null {
  if (!rawText) return null;
  const text = normalizeForMatch(rawText);

  // Remove referências biográficas, geográficas ou de espaços fora da capital que citam Petrobras sem patrocinar o evento
  const sanitizedForPetrobras = text
    .replace(/\bteatro\s+nova\s+iguacu\s+petrobras\b/g, ' ')
    .replace(/\b(?:fundador(?:a)?|criador(?:a)?|ex-diretor(?:a)?|ex-presidente|ex-funcionario|ex-gerente|aposentad[oa])\b[^.,;]{0,50}\bpetrobras\b/g, ' ')
    .replace(/\b(?:perto|proximo|em frente|ao lado|vizinho)\s+d[oa]\s+(?:sede|edificio|predio|posto)?\s*(?:da\s+)?petrobras\b/g, ' ')
    .replace(/\bposto(?:s)?\s+(?:de\s+gasolina\s+)?petrobras\b/g, ' ');

  // 1) Petrobras — exige vínculo com programa, espaço no RJ ou patrocínio/apoio/circulação cultural
  const petrobrasRules: Array<{ regex: RegExp; evidence: string; confidence: 'alta' | 'media' }> = [
    {
      regex: /\b(teatro rival petrobras|petrobras futuros|mam petrobras|orquestra petrobras|selecao petrobras cultural|petrobras cultural)\b/,
      evidence: 'Menção oficial ao programa ou espaço Petrobras',
      confidence: 'alta',
    },
    {
      regex: /\b(ministerio da cultura e petrobras apresentam|petrobras apresenta\w*|patrocinio master[:\s]+petrobras|patrocinio petrobras)\b/,
      evidence: 'Apresentação ou patrocínio máster Petrobras confirmado no texto',
      confidence: 'alta',
    },
    {
      regex: /\bpetrobras\b.{0,50}\b(patrocin\w*|apresenta\w*|realiza\w*|parceria|apoio|incentivo|cultural|edital|circulacao|premio|mostra)\b/,
      evidence: 'Patrocínio ou apoio Petrobras mencionado no texto',
      confidence: 'alta',
    },
    {
      regex: /\b(patrocin\w*|apresenta\w*|apoio|oferecimento|parceria|incentivo|circulacao|premio|espaco|projeto)\b.{0,50}\bpetrobras\b/,
      evidence: 'Petrobras citada como patrocinadora/apoiadora',
      confidence: 'alta',
    },
  ];

  for (const rule of petrobrasRules) {
    if (rule.regex.test(sanitizedForPetrobras)) {
      return {
        brand: 'petrobras',
        evidence: rule.evidence,
        confidence: rule.confidence,
      };
    }
  }

  // 2) Claro — exige vínculo gramatical direto de marca/patrocínio (nunca ", claro," ou "e claro")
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
      regex: /\b(patrocinio(?:\s+master)?(?:\s+da)?|patrocinad[oa]\s+pel[oa]|apresentad[oa]\s+pel[oa]|apresentacao\s+da|oferecimento(?:\s+da)?|parceria\s+(?:com\s+a|da)|clientes?\s+(?:da\s+)?|desconto\w*\s+(?:para\s+clientes?\s+(?:da\s+)?|no\s+)?|pre-venda\s+(?:exclusiva\s+)?(?:para\s+clientes?\s+(?:da\s+)?)?)[:\s]+claro\b/,
      evidence: 'Claro citada em contexto direto de patrocínio, pré-venda ou desconto',
      confidence: 'alta',
    },
    {
      regex: /\bclaro\s+(?:e\s+a\s+|como\s+)?(patrocinadora|patrocina|patrocinio|apresenta|oferece\s+pre-venda|pre-venda|master|oficial)\b/,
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
        confidence: 'alta',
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

export interface RouanetMatchResult {
  project: RouanetProjectEntry;
  isCurrentEdition: boolean;
}

/**
 * Cruza o título de um evento descoberto em bilheterias/portais com projetos captados na Lei Rouanet (SALIC).
 * Suporta tanto nomes compostos quanto marcas distintivas de 1 palavra (ex.: "CasaBloco", "Hacktudo").
 */
export function matchRouanetProject(
  title: string,
  rouanetIndex: RouanetProjectEntry[],
  eventStartDate?: string,
): RouanetMatchResult | null {
  if (!rouanetIndex.length) return null;
  const normTitle = normalizeForMatch(title);
  const titleTokens = extractSignificantTokens(title);
  if (titleTokens.length === 0) return null;

  for (const project of rouanetIndex) {
    const core = project.coreName || extractProjectCoreName(project.nome);
    const normProject = normalizeForMatch(project.nome);

    let matched = false;

    // 1) Nome distintivo exato (ex.: "casabloco", "hacktudo", "classicos do brasil")
    if (core.length >= 6 && !GENERIC_CORE_WORDS.has(core)) {
      const re = new RegExp(`\\b${escapeRegex(core)}\\b`);
      if (re.test(normTitle)) {
        matched = true;
      }
    }

    // 2) Substring longa do nome completo
    if (!matched && normProject.length >= 12 && (normTitle.includes(normProject) || normProject.includes(normTitle))) {
      matched = true;
    }

    // 3) Sobreposição de tokens significativos:
    //    - 2/2 tokens quando o projeto tem 2 tokens (com >= 1 token distintivo)
    //    - 2+ tokens com >= 60% de cobertura (ex.: 2/3) e pelo menos 1 token longo (>= 7 chars)
    //    - ou 3+ tokens para nomes maiores
    if (!matched && project.normalizedTokens.length >= 2) {
      let overlap = 0;
      let hasDistinctiveToken = false;
      let hasLongToken = false;
      for (const tok of titleTokens) {
        if (project.normalizedTokens.includes(tok)) {
          overlap += 1;
          if (tok.length >= 6 && !GENERIC_CORE_WORDS.has(tok)) hasDistinctiveToken = true;
          if (tok.length >= 7 && !GENERIC_CORE_WORDS.has(tok)) hasLongToken = true;
        }
      }
      const coverage = overlap / project.normalizedTokens.length;
      if (
        (project.normalizedTokens.length === 2 && overlap === 2 && hasDistinctiveToken) ||
        (overlap >= 2 && coverage >= 0.6 && hasLongToken) ||
        overlap >= 3
      ) {
        matched = true;
      }
    }

    if (matched) {
      const coversDate = Boolean(
        !eventStartDate ||
          (project.dataTermino && project.dataTermino >= eventStartDate),
      );
      return { project, isCurrentEdition: coversDate };
    }
  }

  return null;
}

export function matchSpcProject(
  title: string,
  spcIndex: SpcProjectEntry[],
  eventStartDate?: string,
): SpcProjectEntry | null {
  if (!spcIndex.length) return null;
  // Regulamento oficial SPC 2026 (pág. 2): projetos só podem ser iniciados a partir de maio de 2027.
  // Evita associar shows de dez/2026 (ex.: na Fundição Progresso) ao plano anual que começa em maio/2027.
  if (eventStartDate && eventStartDate < '2027-05-01') return null;

  const normTitle = normalizeForMatch(title);
  const titleTokens = extractSignificantTokens(title);
  if (titleTokens.length === 0) return null;

  for (const proj of spcIndex) {
    const core = proj.coreName;
    if (core.length >= 8 && !GENERIC_CORE_WORDS.has(core)) {
      const re = new RegExp(`\\b${escapeRegex(core)}\\b`);
      if (re.test(normTitle)) return proj;
    }
    if (proj.normalizedTokens.length >= 2) {
      let overlap = 0;
      for (const tok of titleTokens) {
        if (proj.normalizedTokens.includes(tok)) overlap += 1;
      }
      if (overlap >= Math.min(3, proj.normalizedTokens.length) && overlap >= 2) {
        return proj;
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
    /\b(sao paulo|parintins|belo horizonte|salvador|recife|olinda|curitiba|porto alegre|fortaleza|brasilia|florianopolis|belem|manaus|goiania|campinas|rio das ostras|buzios|petropolis|niteroi|campos dos goytacazes|volta redonda|cabo frio|angra dos reis|rio claro|maceio|vitoria|joao pessoa|aracaju|natal|sao luis|cuiaba)\b/;

  const strongRioVenue =
    /\b(rio de janeiro|copacabana|ipanema|leblon|botafogo|flamengo|lapa|cinelandia|marina da gloria|jockey club|hipodromo da gavea|gavea|lagoa rodrigo de freitas|barra da tijuca|cidade das artes|riocentro|maracana|fundicao progresso|circo voador|vivo rio|farmasi arena|qualistage|praca maua|museu do amanha|theatro municipal|sala cecilia meireles|teatro rival|teatro poeira|teatro claro|petrobras futuros|mam rio|santa teresa|tijuca|urca|gamboa|saude|oswaldo cruz|vidigal)\b/;

  if (!strongRioVenue.test(text)) return false;

  // Se o texto menciona outra cidade (ex.: "Rio Claro - SP" ou "Recife") sem venue/bairro específico do Rio capital, descarta
  if (explicitReject.test(text)) {
    // Caso especial: matéria fala exclusivamente de outra cidade ("no Bairro do Recife" / "em Olinda") e só cita "Rio" de passagem
    const rioSpecificHit =
      /\b(jockey club|marina da gloria|copacabana|ipanema|leblon|botafogo|flamengo|cinelandia|cidade das artes|riocentro|fundicao progresso|circo voador|vivo rio|farmasi arena|theatro municipal|sala cecilia meireles|teatro rival|teatro poeira|teatro claro|petrobras futuros|mam rio|no rio de janeiro|na cidade do rio)\b/;
    if (!rioSpecificHit.test(text)) {
      return false;
    }
  }

  return true;
}

const officialSiteCache = new Map<
  string,
  { brand: Brand; proofUrl: string; evidence: string; ticketUrl?: string } | null
>();

const OFFICIAL_TICKETING_RE =
  /https?:\/\/(?:www\.)?(?:shotgun\.live|sympla\.com\.br|bileto\.sympla\.com\.br|uhuu\.com|eventim\.com\.br|ingresse\.com|ticketmaster\.com\.br)[^\s"'<>)]+/i;

/**
 * Verifica patrocínio da edição atual no site oficial do evento/festival (genérico, sem hardcode).
 * Útil quando um evento é descoberto na agenda carioca e já tem vínculo SALIC de edição anterior
 * ou link oficial citado na matéria.
 */
export async function verifyOfficialSiteSponsorship(options: {
  coreName?: string;
  candidateUrls?: string[];
  expectedBrand?: Brand;
}): Promise<{ brand: Brand; proofUrl: string; evidence: string; ticketUrl?: string } | null> {
  const urlsToTry: string[] = [];

  for (const rawUrl of options.candidateUrls ?? []) {
    if (!rawUrl || !rawUrl.startsWith('http')) continue;
    if (/(instagram|facebook|twitter|x\.com|youtube|tiktok|whatsapp|wa\.me|shotgun\.live|sympla\.com|sopacultural|abihrj|vejario|globo|g1\.globo|mapadosfestivais|google\.com)/i.test(rawUrl)) {
      continue;
    }
    urlsToTry.push(rawUrl);
  }

  // Candidato de domínio oficial canônico para marcas de festivais de 1 palavra distintiva (ex.: casabloco -> casabloco.com / .com.br)
  const coreSlug = (options.coreName ?? '').replace(/[^a-z0-9]/g, '');
  if (coreSlug.length >= 7 && !GENERIC_CORE_WORDS.has(coreSlug)) {
    urlsToTry.push(`https://${coreSlug}.com/`);
    urlsToTry.push(`https://${coreSlug}.com.br/`);
  }

  const uniqueUrls = Array.from(new Set(urlsToTry)).slice(0, 3);
  for (const url of uniqueUrls) {
    if (officialSiteCache.has(url)) {
      const cached = officialSiteCache.get(url) ?? null;
      if (cached && (!options.expectedBrand || cached.brand === options.expectedBrand)) {
        return cached;
      }
      continue;
    }

    try {
      const res = await fetchWithTimeout(url, BROWSER_HEADERS, 6500);
      if (!res.ok) {
        officialSiteCache.set(url, null);
        continue;
      }
      const html = await res.text();
      const text = stripHtml(html).slice(0, 12000);
      const hit = detectBrandSponsorshipInText(text);
      if (hit && hit.confidence === 'alta') {
        const ticketMatch = html.match(OFFICIAL_TICKETING_RE);
        const result = {
          brand: hit.brand,
          proofUrl: res.url || url,
          ...(ticketMatch ? { ticketUrl: ticketMatch[0].replace(/[.,;!?]+$/, '') } : {}),
          evidence: `Confirmado no site oficial (${new URL(res.url || url).hostname}): ${hit.evidence}`,
        };
        officialSiteCache.set(url, result);
        if (!options.expectedBrand || result.brand === options.expectedBrand) {
          return result;
        }
      } else {
        officialSiteCache.set(url, null);
      }
    } catch {
      officialSiteCache.set(url, null);
    }
  }

  return null;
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

  const query = `"${cleanTitle}" ("Petrobras" OR "Claro Clube" OR "patrocínio Claro" OR "apresentado pela Claro")`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;

  try {
    const res = await fetchWithTimeout(url, { ...JSON_HEADERS, Accept: 'application/xml,text/xml' }, 6000);
    if (!res.ok) return null;
    const xml = await res.text();
    const itemRegex = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>[\s\S]*?<\/item>/g;
    const titleTokens = extractSignificantTokens(cleanTitle).slice(0, 3);
    if (titleTokens.length === 0) return null;

    const minTs = Date.now() - 210 * 24 * 60 * 60 * 1000;
    let match: RegExpExecArray | null;
    while ((match = itemRegex.exec(xml)) !== null) {
      const headline = decodeEntities(match[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim());
      const link = match[2].trim();
      const pubTs = Date.parse(match[3].trim());
      if (!Number.isNaN(pubTs) && pubTs < minTs) continue;

      const normHeadline = normalizeForMatch(headline);
      const containsTitle = titleTokens.every((tok) => normHeadline.includes(tok));
      if (!containsTitle) continue;

      const brandHit = detectBrandSponsorshipInText(headline);
      if (brandHit) {
        return {
          brand: brandHit.brand,
          evidence: `Notícia recente: "${headline.slice(0, 120)}"`,
          confidence: brandHit.confidence,
          certeza: brandHit.confidence === 'alta' ? 'confirmado' : 'provavel',
          proofUrl: link,
          corroboratingSources: ['Google News RJ'],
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
  eventStartDate?: string;
  eventUrl?: string;
  candidateOfficialUrls?: string[];
  rouanetIndex?: RouanetProjectEntry[];
  spcIndex?: SpcProjectEntry[];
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
      certeza: 'confirmado',
      proofUrl: options.eventUrl || fixedVenue.websiteUrl,
      venue: fixedVenue,
    };
  }

  // 2) Match textual explícito no evento/matéria
  const textMatch = detectBrandSponsorshipInText(combined);
  if (textMatch) {
    return {
      brand: textMatch.brand,
      evidence: textMatch.evidence,
      confidence: textMatch.confidence,
      certeza: textMatch.confidence === 'alta' ? 'confirmado' : 'provavel',
      ...(options.eventUrl ? { proofUrl: options.eventUrl } : {}),
    };
  }

  // 3) Match no índice oficial da Seleção Petrobras Cultural 2026 (PDF oficial — vigência a partir de maio/2027)
  if (options.spcIndex && options.spcIndex.length > 0) {
    const spcHit = matchSpcProject(options.title, options.spcIndex, options.eventStartDate);
    if (spcHit) {
      return {
        brand: 'petrobras',
        evidence: `Selecionado na Seleção Petrobras Cultural 2026 (${spcHit.modality}): ${spcHit.title}`,
        confidence: 'alta',
        certeza: 'confirmado',
        proofUrl: spcHit.proofUrl,
        corroboratingSources: ['Seleção Petrobras Cultural 2026 (PDF oficial)'],
      };
    }
  }

  // 4) Match no índice oficial da Lei Rouanet (SALIC — captações reais por CNPJ)
  if (options.rouanetIndex && options.rouanetIndex.length > 0) {
    const rouanetHit = matchRouanetProject(options.title, options.rouanetIndex, options.eventStartDate);
    if (rouanetHit) {
      const { project, isCurrentEdition } = rouanetHit;
      const valorFmt = project.valorCaptado.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
        maximumFractionDigits: 0,
      });

      if (isCurrentEdition) {
        return {
          brand: project.brand,
          evidence: `Lei Rouanet ativa (PRONAC ${project.pronac} — ${project.doador ?? project.brand}): ${project.nome} (${valorFmt} captados).`,
          confidence: 'alta',
          certeza: 'confirmado',
          proofUrl: `https://versalic.cultura.gov.br/#/projetos/${project.pronac}`,
          pronac: project.pronac,
          corroboratingSources: ['Lei Rouanet (SALIC)'],
        };
      }

      // Edição anterior captou no SALIC (ex.: CasaBloco 2026 PRONAC 256201 R$ 3,5M).
      // Verifica site oficial da edição atual antes de classificar como "confirmado"!
      const officialCheck = await verifyOfficialSiteSponsorship({
        coreName: project.coreName,
        candidateUrls: options.candidateOfficialUrls,
        expectedBrand: project.brand,
      });

      if (officialCheck) {
        return {
          brand: officialCheck.brand,
          evidence: `${officialCheck.evidence} · Histórico Lei Rouanet (PRONAC ${project.pronac}, ${valorFmt} captados na edição anterior).`,
          confidence: 'alta',
          certeza: 'confirmado',
          proofUrl: officialCheck.proofUrl,
          ...(officialCheck.ticketUrl ? { ticketUrl: officialCheck.ticketUrl } : {}),
          pronac: project.pronac,
          corroboratingSources: ['Lei Rouanet (SALIC)', `Site oficial (${new URL(officialCheck.proofUrl).hostname})`],
        };
      }

      // Sem confirmação oficial da edição atual ainda -> classifica honestamente como "provavel"
      return {
        brand: project.brand,
        evidence: `Forte indício documental: edição anterior captou via Lei Rouanet (PRONAC ${project.pronac} — ${valorFmt}); aguardando prova documental da edição atual.`,
        confidence: 'media',
        certeza: 'provavel',
        proofUrl: `https://versalic.cultura.gov.br/#/projetos/${project.pronac}`,
        pronac: project.pronac,
        corroboratingSources: ['Lei Rouanet (SALIC)'],
      };
    }
  }

  // 5) Verificação web cruzada (orçamento controlado pelo caller)
  if (options.allowWebLookup) {
    return verifySponsorshipViaWebNews(options.title);
  }

  return null;
}
