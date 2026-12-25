import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import {
  detectBrandSponsorshipInText,
  isRioDeJaneiroEvent,
  matchFixedVenue,
  normalizeForMatch,
} from './sponsorship-verifier';
import {
  decodeEntities,
  fetchWithTimeout,
  inferCategory,
  inferVenueAndNeighborhoodFromText,
  JSON_HEADERS,
  slugify,
} from './types';

export interface RssItem {
  title: string;
  link: string;
  pubDate: string;
  description: string;
}

export async function fetchGoogleNewsRss(query: string, timeoutMs = 10000): Promise<RssItem[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;
  const res = await fetchWithTimeout(
    url,
    { ...JSON_HEADERS, Accept: 'application/xml,text/xml;q=0.9,*/*;q=0.8' },
    timeoutMs,
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} Google News RSS`);
  }
  const xml = await res.text();
  const items: RssItem[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let m: RegExpExecArray | null;

  while ((m = itemRegex.exec(xml)) !== null) {
    const block = m[1];
    const extract = (tag: string) => {
      const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
      if (!match) return '';
      return decodeEntities(
        match[1]
          .replace(/<!\[CDATA\[|\]\]>/g, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
      );
    };
    const title = extract('title').replace(/\s+-\s+.{2,35}$/, '').trim();
    const link = extract('link');
    const pubDate = extract('pubDate');
    const description = extract('description');
    if (title && link) {
      items.push({ title, link, pubDate, description });
    }
  }

  return items;
}

const CORPORATE_NOISE =
  /\b(acoes?|b3|ibovespa|dividendos?|balanco|lucro|prejuizo|trimestre|petroleo|barril|brent|refinaria|plataforma|lula|bolsonaro|governo|greve|demissao|protesto|sindicato|operadora|banda larga|fibra|5g|anatel|planos? de celular|roaming|fatura|reclamacao|procon|lubrax|camisa do flamengo|manto do mengao|futebol|brasileirao|libertadores)\b/;

const CULTURAL_SIGNAL =
  /\b(show|festival|festa|teatro|espetaculo|peca|musical|concerto|orquestra|samba|bossa|mpb|rock|bloco|carnaval|exposicao|mostra|cinema|filme|museu|galeria|rio open|rio2c|web summit|gastronomia|edital|selecao|cultural|ingresso|pre-venda|palco|turne|apresenta|temporada|casabloco|baianasystem)\b/;

export function rssItemsToEvents(options: {
  items: RssItem[];
  sourceId: string;
  discoverySource: string;
  maxAgeDays?: number;
  maxItems?: number;
  requireRio?: boolean;
  extraFilter?: (item: RssItem) => boolean;
}): { events: CulturalEvent[]; checkedCount: number } {
  const now = new Date();
  const nowISO = now.toISOString();
  const maxAgeMs = (options.maxAgeDays ?? 210) * 24 * 60 * 60 * 1000;
  const minEventDate = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const events: CulturalEvent[] = [];
  const seen = new Set<string>();

  for (const item of options.items) {
    if (options.extraFilter && !options.extraFilter(item)) continue;

    const combined = `${item.title} ${item.description}`;
    const norm = normalizeForMatch(combined);

    if (
      CORPORATE_NOISE.test(norm) &&
      !/\b(festival|show|teatro|espetaculo|rio open|selecao petrobras cultural|casabloco)\b/.test(norm)
    ) {
      continue;
    }
    if (!CULTURAL_SIGNAL.test(norm)) continue;

    const pubTs = Date.parse(item.pubDate);
    if (!Number.isNaN(pubTs) && now.getTime() - pubTs > maxAgeMs) continue;

    if ((options.requireRio ?? true) && !isRioDeJaneiroEvent(combined)) continue;

    const venue = matchFixedVenue(combined);
    const brandMatch = venue
      ? {
          brand: venue.brand,
          evidence: `Espaço com patrocínio fixo: ${venue.name}`,
          confidence: 'alta' as const,
        }
      : detectBrandSponsorshipInText(combined);
    if (!brandMatch) continue;

    const pubRef = !Number.isNaN(pubTs) ? new Date(pubTs) : now;
    const explicitDate =
      parseBrazilianDateRange(item.title, pubRef) ??
      parseBrazilianDateRange(item.description, pubRef);
    const parsed =
      explicitDate ??
      (!Number.isNaN(pubTs) ? parseBrazilianDateRange(pubRef.toISOString().slice(0, 10), now) : null);
    if (!parsed) continue;

    const endCheck = parsed.endDate ?? parsed.startDate;
    if (endCheck < minEventDate) continue;

    const titleClean = item.title.slice(0, 140);
    const key = `${brandMatch.brand}-${slugify(titleClean).slice(0, 32)}-${parsed.startDate.slice(0, 7)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const inferredLocation = inferVenueAndNeighborhoodFromText(combined);
    const certainty =
      explicitDate && brandMatch.confidence === 'alta' ? 'confirmado' : 'provavel';

    events.push({
      id: `scraper-${options.sourceId}-${slugify(titleClean).slice(0, 32)}-${parsed.startDate}`,
      title: titleClean,
      brand: brandMatch.brand,
      sponsorshipType: venue ? 'fixo' : 'pontual',
      category: inferCategory(combined, 'festival'),
      ...(venue ? { venueId: venue.id } : {}),
      venueName: venue?.name ?? inferredLocation.venueName,
      neighborhood: venue?.neighborhood ?? inferredLocation.neighborhood,
      region: venue?.region ?? (inferredLocation.region === 'outra' ? 'centro-lapa' : inferredLocation.region),
      startDate: parsed.startDate,
      ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
      priceInfo:
        brandMatch.brand === 'claro'
          ? 'Consulte benefícios Claro Clube / link oficial'
          : 'Consulte bilheteria ou gratuidade no link',
      description:
        item.description && item.description.length > 25 && item.description !== item.title
          ? item.description.slice(0, 280)
          : `Evento identificado via ${options.discoverySource}.`,
      url: item.link,
      sponsorshipProofUrl: item.link,
      tags: [brandMatch.brand, slugify(options.discoverySource)],
      status: 'confirmado',
      certeza: certainty,
      verifiedAt: nowISO,
      source: 'scraper',
      scrapedAt: nowISO,
      discoverySource: options.discoverySource,
      discoverySources: [options.discoverySource],
      sponsorshipEvidence: brandMatch.evidence,
      confidence: brandMatch.confidence,
    });

    if (events.length >= (options.maxItems ?? 16)) break;
  }

  return { events, checkedCount: options.items.length };
}
