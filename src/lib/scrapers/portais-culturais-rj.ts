import { parseBrazilianDateRange } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import {
  detectBrandSponsorshipInText,
  isRioDeJaneiroEvent,
  matchFixedVenue,
  verifyEventSponsorship,
} from './sponsorship-verifier';
import {
  buildReport,
  detectWafBlock,
  fetchWithTimeout,
  inferCategory,
  inferVenueAndNeighborhoodFromText,
  JSON_HEADERS,
  mapWithConcurrency,
  slugify,
  stripHtml,
  type ScraperAdapter,
  type ScraperContext,
} from './types';
import type { WpPostItem } from './wp-json';

interface PortalEndpoint {
  portal: string;
  url: string;
  genericAgenda?: boolean;
}

const PORTAL_ENDPOINTS: PortalEndpoint[] = [
  // Sopa Cultural — marcas + grandes palcos/agendas do Rio
  {
    portal: 'Sopa Cultural',
    url: 'https://sopacultural.com/wp-json/wp/v2/posts?search=petrobras&per_page=15',
  },
  {
    portal: 'Sopa Cultural',
    url: 'https://sopacultural.com/wp-json/wp/v2/posts?search=teatro+claro&per_page=12',
  },
  {
    portal: 'Sopa Cultural',
    url: 'https://sopacultural.com/wp-json/wp/v2/posts?search=claro+clube&per_page=10',
  },
  {
    portal: 'Sopa Cultural',
    url: 'https://sopacultural.com/wp-json/wp/v2/posts?search=jockey+club&per_page=20',
    genericAgenda: true,
  },
  {
    portal: 'Sopa Cultural',
    url: 'https://sopacultural.com/wp-json/wp/v2/posts?search=marina+da+gloria&per_page=10',
    genericAgenda: true,
  },
  {
    portal: 'Sopa Cultural',
    url: 'https://sopacultural.com/wp-json/wp/v2/posts?search=fundicao+progresso&per_page=10',
    genericAgenda: true,
  },

  // ABIH-RJ / HotéisRIO — agenda de turismo e grandes eventos do Rio
  {
    portal: 'ABIH-RJ',
    url: 'https://abihrj.com.br/wp-json/wp/v2/posts?search=petrobras&per_page=10',
  },
  {
    portal: 'ABIH-RJ',
    url: 'https://abihrj.com.br/wp-json/wp/v2/posts?search=claro&per_page=8',
  },
  {
    portal: 'ABIH-RJ',
    url: 'https://abihrj.com.br/wp-json/wp/v2/posts?search=jockey+club&per_page=20',
    genericAgenda: true,
  },

  // Veja Rio
  {
    portal: 'Veja Rio',
    url: 'https://vejario.abril.com.br/wp-json/wp/v2/posts?search=petrobras&per_page=10',
  },
  {
    portal: 'Veja Rio',
    url: 'https://vejario.abril.com.br/wp-json/wp/v2/posts?search=teatro+claro&per_page=8',
  },

  // Mapa dos Festivais
  {
    portal: 'Mapa dos Festivais',
    url: 'https://mapadosfestivais.com.br/wp-json/wp/v2/posts?search=petrobras&per_page=8',
  },
  {
    portal: 'Mapa dos Festivais',
    url: 'https://mapadosfestivais.com.br/wp-json/wp/v2/posts?search=claro&per_page=8',
  },
];

const TICKETING_URL_REGEX =
  /https?:\/\/(?:www\.)?(?:shotgun\.live|sympla\.com\.br|bileto\.sympla\.com\.br|uhuu\.com|eventim\.com\.br|ingresse\.com|ticketmaster\.com\.br|feverup\.com|eleventickets\.com|blueticket\.com\.br|guicheweb\.com\.br|bilheteriadigital\.com)[^\s"'<>)]+/gi;

function extractArticleLinks(html: string): {
  ticketUrls: string[];
  otherUrls: string[];
} {
  const rawLinks = Array.from(new Set(html.match(/https?:\/\/[^"'\s<>)]+/gi) ?? []));
  const ticketUrls: string[] = [];
  const otherUrls: string[] = [];

  for (const raw of rawLinks) {
    const clean = raw.replace(/[.,;!?]+$/, '');
    if (/(wp-content|wp-includes|gravatar|schema\.org|w3\.org|googleapis)/i.test(clean)) continue;
    if (TICKETING_URL_REGEX.test(clean)) {
      TICKETING_URL_REGEX.lastIndex = 0;
      ticketUrls.push(clean);
    } else {
      otherUrls.push(clean);
    }
  }
  return { ticketUrls, otherUrls };
}

function inferTicketPlatformLabel(url: string): string | null {
  if (/shotgun\.live/i.test(url)) return 'Ingressos via Shotgun';
  if (/sympla\.com\.br/i.test(url)) return 'Ingressos via Sympla';
  if (/uhuu\.com/i.test(url)) return 'Ingressos via Uhuu';
  if (/eventim\.com\.br/i.test(url)) return 'Ingressos via Eventim';
  if (/ticketmaster\.com\.br/i.test(url)) return 'Ingressos via Ticketmaster';
  if (/ingresse\.com/i.test(url)) return 'Ingressos via Ingresse';
  return null;
}

const PORTAL_NOISE =
  /\b(lista completa|festivais que ja anunciaram|festivais custando|guia completo|melhores festivais|dicas de viagem|promocao de passagens|previsao do tempo|nivel de calor|onda de calor|alerta meteorologico|veja cuidados|transito no rio|interdicao de vias)\b/i;

export const portaisCulturaisRjScraper: ScraperAdapter = {
  id: 'portais-culturais-rj',
  name: 'Portais RJ (Sopa, ABIH-RJ, Veja Rio, Mapa)',
  brand: 'ambas',
  group: 'empresas-portais',
  method: 'WP-JSON',
  windowDays: 180,
  async run(context?: ScraperContext) {
    const startedAt = Date.now();
    const portalStats = new Map<string, { ok: number; fail: number; blocked: boolean; posts: number }>();

    try {
      const now = new Date();
      const nowISO = now.toISOString();
      const minDateISO = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      const minPubDate = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      const responses = await mapWithConcurrency(PORTAL_ENDPOINTS, 5, async (ep) => {
        const stat = portalStats.get(ep.portal) ?? { ok: 0, fail: 0, blocked: false, posts: 0 };
        portalStats.set(ep.portal, stat);
        try {
          const res = await fetchWithTimeout(ep.url, JSON_HEADERS, 14000);
          if (!res.ok) {
            const txt = await res.text().catch(() => '');
            if (detectWafBlock(res.status, txt)) stat.blocked = true;
            stat.fail += 1;
            return [];
          }
          const data = (await res.json()) as WpPostItem[];
          if (!Array.isArray(data)) {
            stat.fail += 1;
            return [];
          }
          stat.ok += 1;
          stat.posts += data.length;
          return data.map((item) => ({ portal: ep.portal, item, genericAgenda: Boolean(ep.genericAgenda) }));
        } catch {
          stat.fail += 1;
          return [];
        }
      });

      const subSourceNotes: string[] = [];
      let totalOkPortals = 0;
      for (const [portal, stat] of portalStats.entries()) {
        if (stat.ok > 0) {
          totalOkPortals += 1;
          subSourceNotes.push(`${portal}: ${stat.posts} posts`);
        } else {
          subSourceNotes.push(
            `${portal}: ${stat.blocked ? 'bloqueado (WAF)' : 'indisponível/timeout'}`,
          );
        }
      }
      subSourceNotes.push('Riotur, Diário do Rio e Live Hoje retornam 403 WAF (cobertos via Google News RSS)');

      if (totalOkPortals === 0) {
        const anyBlocked = Array.from(portalStats.values()).some((s) => s.blocked);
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
            statusOverride: anyBlocked ? 'blocked' : 'error',
            errorMessage: 'Nenhum portal cultural WP-JSON respondeu',
            subSourceNotes,
          }),
        };
      }

      // Deduplica posts pelo par (portal, id) preservando a prioridade de consultas específicas
      const uniqueEntriesMap = new Map<
        string,
        { portal: string; item: WpPostItem; genericAgenda: boolean }
      >();
      for (const batch of responses) {
        for (const entry of batch) {
          const k = `${entry.portal}:${entry.item.id}`;
          if (!uniqueEntriesMap.has(k)) uniqueEntriesMap.set(k, entry);
        }
      }

      const rawEntries = Array.from(uniqueEntriesMap.values());
      const events: CulturalEvent[] = [];
      const seen = new Set<string>();

      for (const { portal, item, genericAgenda } of rawEntries) {
        const pubDateISO = (item.date ?? '').slice(0, 10);
        if (pubDateISO && pubDateISO < minPubDate) continue;

        const title = stripHtml(item.title?.rendered ?? '');
        if (!title || title.length < 6) continue;
        if (PORTAL_NOISE.test(title)) continue;

        const rawHtml = item.content?.rendered ?? '';
        const excerpt = stripHtml(item.excerpt?.rendered ?? '');
        const fullBody = stripHtml(rawHtml).slice(0, 7500);
        const combined = `${title} ${excerpt} ${fullBody}`;

        // Exige localização na cidade do Rio de Janeiro (capital)
        if (!isRioDeJaneiroEvent(combined)) continue;

        const pubRef = pubDateISO ? new Date(`${pubDateISO}T12:00:00Z`) : now;

        // Parse da data: prioriza título, depois trecho próximo a Rio/Jockey/palco, depois resumo/corpo
        const explicitDate =
          parseBrazilianDateRange(title, pubRef) ??
          parseBrazilianDateRange(excerpt, pubRef) ??
          parseBrazilianDateRange(fullBody.slice(0, 2600), pubRef);
        const parsed =
          explicitDate ?? (pubDateISO ? parseBrazilianDateRange(pubDateISO, now) : null);
        if (!parsed) continue;
        if ((parsed.endDate ?? parsed.startDate) < minDateISO) continue;

        const { ticketUrls, otherUrls } = extractArticleLinks(rawHtml);

        // Verifica patrocínio (1º menção direta / espaço fixo, depois cruzamento SALIC + SPC 2026 + site oficial)
        const titleBrand = detectBrandSponsorshipInText(title);
        const titleVenue = matchFixedVenue(title) ?? matchFixedVenue(excerpt);

        let sponsor: {
          brand: 'claro' | 'petrobras';
          evidence: string;
          confidence: 'alta' | 'media';
          certeza: 'confirmado' | 'provavel' | 'suposicao';
          proofUrl?: string;
          ticketUrl?: string;
          venue?: ReturnType<typeof matchFixedVenue> extends infer V ? Exclude<V, null> : never;
          pronac?: string;
          corroboratingSources: string[];
        } | null =
          titleBrand && titleBrand.confidence === 'alta'
            ? {
                brand: titleBrand.brand,
                evidence: titleBrand.evidence,
                confidence: 'alta',
                certeza: explicitDate ? 'confirmado' : 'provavel',
                proofUrl: item.link,
                venue: titleVenue && titleVenue.brand === titleBrand.brand ? titleVenue : undefined,
                pronac: undefined,
                corroboratingSources: [],
              }
            : null;

        if (!sponsor) {
          const verified = await verifyEventSponsorship({
            title,
            venueName: titleVenue?.name,
            description: genericAgenda ? title : combined,
            eventStartDate: parsed.startDate,
            eventUrl: item.link,
            candidateOfficialUrls: otherUrls,
            rouanetIndex: context?.rouanetIndex,
            spcIndex: context?.spcIndex,
            allowWebLookup: false,
          });

          // Em consultas genéricas por palco (ex.: "jockey club"), verifica também menção explícita de patrocínio no corpo completo
          if (verified) {
            sponsor = {
              brand: verified.brand,
              evidence: verified.evidence,
              confidence: verified.confidence,
              certeza: explicitDate ? verified.certeza : 'provavel',
              proofUrl: verified.proofUrl ?? item.link,
              ticketUrl: verified.ticketUrl,
              venue: verified.venue,
              pronac: verified.pronac,
              corroboratingSources: verified.corroboratingSources ?? [],
            };
          } else {
            const bodyBrand = detectBrandSponsorshipInText(fullBody);
            if (bodyBrand && bodyBrand.confidence === 'alta') {
              sponsor = {
                brand: bodyBrand.brand,
                evidence: `${bodyBrand.evidence} (matéria em ${portal})`,
                confidence: 'alta',
                certeza: explicitDate ? 'confirmado' : 'provavel',
                proofUrl: item.link,
                venue: titleVenue && titleVenue.brand === bodyBrand.brand ? titleVenue : undefined,
                pronac: undefined,
                corroboratingSources: [],
              };
            }
          }
        }

        if (!sponsor) continue;

        // Só trata como espaço fixo quando o título/local principal é o espaço fixo (não uma menção secundária no meio do texto)
        const matchingVenue =
          sponsor.venue && sponsor.venue.brand === sponsor.brand ? sponsor.venue : null;

        const loc = inferVenueAndNeighborhoodFromText(`${title} ${excerpt} ${fullBody.slice(0, 1400)}`);
        const useFixedVenue =
          matchingVenue &&
          (matchFixedVenue(title) !== null ||
            loc.venueName === 'Rio de Janeiro' ||
            loc.venueName.toLowerCase().includes(matchingVenue.name.toLowerCase().slice(0, 8)));

        const key = `${sponsor.brand}-${slugify(title).slice(0, 32)}-${parsed.startDate.slice(0, 7)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const articleUrl =
          item.link && item.link.startsWith('http') ? item.link : 'https://sopacultural.com/';
        // Se a matéria ou site oficial traz link direto de bilheteria (ex.: Shotgun, Sympla, Uhuu), prioriza para o botão de ingressos
        const bestTicketUrl = ticketUrls[0] ?? sponsor.ticketUrl ?? articleUrl;
        const ticketPriceLabel =
          (bestTicketUrl !== articleUrl ? inferTicketPlatformLabel(bestTicketUrl) : null) ??
          'Consulte ingressos e programação no link oficial';

        // Constrói descrição informativa preservando atrações citadas no corpo (ex.: programação/lineup)
        let richDescription = excerpt || fullBody.slice(0, 340);
        const progIdx = fullBody.search(/Programação|Serviço|atrações|line-up|Noite dos Tambores|BaianaSystem/i);
        if (progIdx > 0) {
          const extra = fullBody.slice(progIdx, progIdx + 340).trim();
          if (extra && !richDescription.toLowerCase().includes(extra.slice(0, 24).toLowerCase())) {
            richDescription = `${richDescription.slice(0, 150)} · ${extra}`;
          }
        }

        const extraTags: string[] = [sponsor.brand, slugify(portal)];
        if (ticketUrls.some((u) => /shotgun\.live/i.test(u)) || /shotgun\.live/i.test(bestTicketUrl)) {
          extraTags.push('shotgun');
        }
        if (ticketUrls.some((u) => /sympla\.com\.br/i.test(u)) || /sympla\.com\.br/i.test(bestTicketUrl)) {
          extraTags.push('sympla');
        }
        if (sponsor.pronac) extraTags.push(`pronac ${sponsor.pronac}`);

        const discoverySources = Array.from(
          new Set([portal, ...(sponsor.corroboratingSources ?? [])]),
        );

        events.push({
          id: `scraper-portal-${slugify(portal)}-${item.id}`,
          title: title.slice(0, 140),
          brand: sponsor.brand,
          sponsorshipType: useFixedVenue ? 'fixo' : 'pontual',
          category: inferCategory(combined, 'festival'),
          ...(useFixedVenue && matchingVenue ? { venueId: matchingVenue.id } : {}),
          venueName: useFixedVenue && matchingVenue ? matchingVenue.name : loc.venueName,
          neighborhood:
            useFixedVenue && matchingVenue ? matchingVenue.neighborhood : loc.neighborhood,
          region:
            useFixedVenue && matchingVenue
              ? matchingVenue.region
              : loc.region === 'outra'
                ? 'centro-lapa'
                : loc.region,
          startDate: parsed.startDate,
          ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
          priceInfo: ticketPriceLabel,
          description: richDescription.slice(0, 440),
          url: bestTicketUrl,
          sponsorshipProofUrl: sponsor.proofUrl ?? articleUrl,
          tags: Array.from(new Set(extraTags)),
          status: 'confirmado',
          certeza: sponsor.certeza,
          verifiedAt: nowISO,
          source: 'scraper',
          scrapedAt: nowISO,
          discoverySource: portal,
          discoverySources,
          sponsorshipEvidence: sponsor.evidence,
          ...(sponsor.pronac ? { pronac: sponsor.pronac } : {}),
          confidence: sponsor.confidence,
        });
      }

      events.sort((a, b) => a.startDate.localeCompare(b.startDate));
      const finalEvents = events.slice(0, 36);

      return {
        events: finalEvents,
        report: buildReport({
          sourceId: this.id,
          sourceName: this.name,
          brand: this.brand,
          group: this.group,
          method: this.method,
          windowDays: this.windowDays,
          startedAt,
          events: finalEvents,
          checkedCount: rawEntries.length,
          subSourceNotes,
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
          errorMessage: error instanceof Error ? error.message : 'Erro nos portais culturais RJ',
          subSourceNotes: Array.from(portalStats.keys()),
        }),
      };
    }
  },
};
