import salicSnapshot from '@/data/salic-open-data-snapshot.json';
import { readSalicIndexCache, writeSalicIndexCache } from '@/lib/storage';
import type { Brand, CulturalEvent } from '@/types/event';
import {
  extractProjectCoreName,
  extractSignificantTokens,
  isRioDeJaneiroEvent,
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
  type RouanetProjectEntry,
  type ScraperAdapter,
} from './types';

interface SalicDoacaoItem {
  PRONAC: string;
  valor?: number;
  data_recibo?: string;
  nome_projeto?: string;
  cgccpf?: string;
  nome_doador?: string;
}

interface SalicProjectItem {
  PRONAC: string;
  nome?: string;
  resumo?: string;
  data_inicio?: string;
  data_termino?: string;
  UF?: string;
  municipio?: string;
  valor_captado?: number;
  segmento?: string;
}

interface AggregatedDonation {
  pronac: string;
  nome: string;
  brand: Brand;
  doador: string;
  totalValor: number;
  latestRecibo: string;
}

const PETROBRAS_MAIN_CNPJ = '33000167000101';
const CLARO_CNPJS = ['40432544000147', '40432544010100'];
// Petrobras tem ~12.048 doações históricas ordenadas cronologicamente; começar em 11400 cobre todo 2025-2027+
const PETROBRAS_TAIL_START = 11400;
const MIN_RECIBO_DATE = '2025-10-01';

async function fetchDoacoesPage(
  cnpj: string,
  offset: number,
  limit = 100,
): Promise<{ items: SalicDoacaoItem[]; status: number; eof: boolean; error?: string }> {
  const url = `https://api.salic.cultura.gov.br/api/v1/incentivadores/${cnpj}/doacoes?limit=${limit}&offset=${offset}`;
  try {
    const res = await fetchWithTimeout(url, JSON_HEADERS, 18000);
    if (res.status === 404) {
      return { items: [], status: 404, eof: true };
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return {
        items: [],
        status: res.status,
        eof: false,
        error: detectWafBlock(res.status, txt) ?? `HTTP ${res.status}`,
      };
    }
    const json = (await res.json()) as { _embedded?: { doacoes?: SalicDoacaoItem[] } };
    const items = json._embedded?.doacoes ?? [];
    return { items, status: 200, eof: items.length < limit };
  } catch (err) {
    return {
      items: [],
      status: 0,
      eof: false,
      error: err instanceof Error ? err.message : 'Timeout SALIC',
    };
  }
}

export const salicRouanetScraper: ScraperAdapter = {
  id: 'salic-rouanet',
  name: 'Lei Rouanet (SALIC / MinC)',
  brand: 'ambas',
  group: 'leis-incentivo',
  method: 'API REST',
  windowDays: 365,
  async run() {
    const startedAt = Date.now();
    const notes: string[] = [];

    try {
      const todayISO = new Date().toISOString().slice(0, 10);
      const nowISO = new Date().toISOString();

      // 1) Coleta 100% das doações recentes da Claro (todos os CNPJs) + cauda completa da Petrobras
      const claroPagesPromise = Promise.all(
        CLARO_CNPJS.map((cnpj) => fetchDoacoesPage(cnpj, 0, 100)),
      );

      const petroOffsets = [
        PETROBRAS_TAIL_START,
        PETROBRAS_TAIL_START + 100,
        PETROBRAS_TAIL_START + 200,
        PETROBRAS_TAIL_START + 300,
        PETROBRAS_TAIL_START + 400,
        PETROBRAS_TAIL_START + 500,
        PETROBRAS_TAIL_START + 600,
        PETROBRAS_TAIL_START + 700,
      ];

      const petroPagesPromise = mapWithConcurrency(petroOffsets, 4, (off) =>
        fetchDoacoesPage(PETROBRAS_MAIN_CNPJ, off, 100),
      );

      // 2) Em paralelo, lista os 100 projetos mais captados do RJ em 2025 e 2026 para cruzar município/vigência
      const rjProjectsPromise = Promise.allSettled(
        [26, 25].map(async (ano) => {
          const url = `https://api.salic.cultura.gov.br/api/v1/projetos/?UF=RJ&ano_projeto=${ano}&limit=100&sort=valor_captado:desc`;
          const res = await fetchWithTimeout(url, JSON_HEADERS, 18000);
          if (!res.ok) throw new Error(`HTTP ${res.status} projetos ano=${ano}`);
          const json = (await res.json()) as { _embedded?: { projetos?: SalicProjectItem[] } };
          return json._embedded?.projetos ?? [];
        }),
      );

      const [claroPages, petroInitialPages, rjProjectResults] = await Promise.all([
        claroPagesPromise,
        petroPagesPromise,
        rjProjectsPromise,
      ]);

      // Se a última página da Petrobras veio cheia (100 itens), continua caminhando até o fim real
      const petroPages = [...petroInitialPages];
      let lastNonEofOffset = PETROBRAS_TAIL_START + 700;
      const lastBatchPage = petroInitialPages[petroInitialPages.length - 1];
      if (lastBatchPage && lastBatchPage.status === 200 && !lastBatchPage.eof) {
        for (let step = 1; step <= 6; step += 1) {
          lastNonEofOffset += 100;
          const extra = await fetchDoacoesPage(PETROBRAS_MAIN_CNPJ, lastNonEofOffset, 100);
          petroPages.push(extra);
          if (extra.eof || extra.status !== 200) break;
        }
      }

      const allPages = [...claroPages, ...petroPages];
      const succeededPages = allPages.filter((p) => p.status === 200);
      const errorPages = allPages.filter((p) => p.error);

      if (succeededPages.length === 0) {
        const firstErr = errorPages[0]?.error ?? 'API SALIC inacessível ou timeout';
        const isBlocked = errorPages.some((p) => p.status === 403 || p.status === 429);
        const persisted = await readSalicIndexCache();
        const fallbackEntries = (
          Array.isArray(persisted?.entries) && persisted.entries.length > 0
            ? persisted.entries
            : salicSnapshot.entries
        ) as RouanetProjectEntry[];
        const snapshotDate = (persisted?.exportedAt ?? salicSnapshot.exportedAt).slice(0, 10);

        return {
          events: [],
          rouanetIndex: fallbackEntries,
          report: buildReport({
            sourceId: this.id,
            sourceName: this.name,
            brand: this.brand,
            group: this.group,
            method: this.method,
            windowDays: this.windowDays,
            startedAt,
            events: [],
            statusOverride: isBlocked ? 'blocked' : 'error',
            httpStatus: errorPages[0]?.status || undefined,
            checkedCount: fallbackEntries.length,
            errorMessage: `${firstErr} — usando índice oficial SALIC (${fallbackEntries.length} PRONACs de ${snapshotDate}) para cruzamento`,
            subSourceNotes: [
              `Fallback transparente: ${fallbackEntries.length} PRONACs oficiais Petrobras/Claro preservados para cruzamento em portais e bilheterias`,
            ],
          }),
        };
      }

      const byPronac = new Map<string, AggregatedDonation>();
      let totalDonationsScanned = 0;

      const ingestDonations = (items: SalicDoacaoItem[], brand: Brand) => {
        for (const d of items) {
          totalDonationsScanned += 1;
          if (!d.PRONAC || !d.nome_projeto) continue;
          const recibo = (d.data_recibo ?? '').slice(0, 10);
          if (recibo && recibo < MIN_RECIBO_DATE) continue;

          const prev = byPronac.get(d.PRONAC);
          if (!prev) {
            byPronac.set(d.PRONAC, {
              pronac: d.PRONAC,
              nome: d.nome_projeto.trim(),
              brand,
              doador: (d.nome_doador ?? (brand === 'petrobras' ? 'Petrobras S.A.' : 'Claro S/A')).trim(),
              totalValor: d.valor ?? 0,
              latestRecibo: recibo,
            });
          } else {
            prev.totalValor += d.valor ?? 0;
            if (recibo > prev.latestRecibo) prev.latestRecibo = recibo;
          }
        }
      };

      for (const p of claroPages) ingestDonations(p.items, 'claro');
      for (const p of petroPages) ingestDonations(p.items, 'petrobras');

      const rjByPronac = new Map<string, SalicProjectItem>();
      for (const res of rjProjectResults) {
        if (res.status === 'fulfilled') {
          for (const proj of res.value) {
            if (proj.PRONAC) rjByPronac.set(proj.PRONAC, proj);
          }
        }
      }

      notes.push(
        `${totalDonationsScanned} recibos checados (${byPronac.size} PRONACs desde out/2025; ${rjByPronac.size} projetos RJ 25/26)`,
      );

      // Identifica candidatos prioritários para buscar detalhe (município + vigência + resumo):
      // 1) Todos os PRONACs da Claro recentes
      // 2) Todos os PRONACs que já apareceram na lista RJ 25/26
      // 3) PRONACs recentes da Petrobras com pista do Rio no nome ou recibo >= 2026-09-01
      const detailCandidates: AggregatedDonation[] = [];
      const seenDetail = new Set<string>();
      const pushCandidate = (agg: AggregatedDonation) => {
        if (seenDetail.has(agg.pronac)) return;
        seenDetail.add(agg.pronac);
        detailCandidates.push(agg);
      };

      for (const agg of byPronac.values()) {
        if (agg.brand === 'claro') pushCandidate(agg);
      }
      for (const agg of byPronac.values()) {
        if (rjByPronac.has(agg.pronac)) pushCandidate(agg);
      }
      for (const agg of Array.from(byPronac.values()).sort((a, b) =>
        b.latestRecibo.localeCompare(a.latestRecibo),
      )) {
        if (detailCandidates.length >= 36) break;
        if (
          agg.latestRecibo >= '2026-09-01' ||
          /(rio|carioca|bloco|samba|carnaval|flamengo|copacabana|lapa|vidigal|mam|municipal|poeira|rival|marina|jockey)/i.test(
            agg.nome,
          )
        ) {
          pushCandidate(agg);
        }
      }

      const detailsByPronac = new Map<string, SalicProjectItem>();
      for (const [pronac, item] of rjByPronac.entries()) {
        if (byPronac.has(pronac)) {
          detailsByPronac.set(pronac, item);
        }
      }

      const toFetch = detailCandidates.filter((c) => !detailsByPronac.has(c.pronac)).slice(0, 18);
      await mapWithConcurrency(toFetch, 8, async (agg) => {
        try {
          const res = await fetchWithTimeout(
            `https://api.salic.cultura.gov.br/api/v1/projetos/${agg.pronac}`,
            JSON_HEADERS,
            9000,
          );
          if (!res.ok) return;
          const detail = (await res.json()) as SalicProjectItem;
          if (detail.PRONAC) {
            detailsByPronac.set(agg.pronac, detail);
          }
        } catch {
          // timeout pontual em um projeto não interrompe o restante
        }
      });

      // Monta o índice COMPLETO de cruzamento (`rouanetIndex`) com TODOS os projetos recentes
      // cujo município é Rio de Janeiro (ou ainda não rejeitado como outro estado)
      const rouanetIndex: RouanetProjectEntry[] = [];
      const events: CulturalEvent[] = [];

      for (const agg of byPronac.values()) {
        const detail = detailsByPronac.get(agg.pronac);
        const uf = (detail?.UF ?? '').toUpperCase();
        const mun = (detail?.municipio ?? '').toLowerCase();

        const confirmedOtherCity =
          Boolean(detail) &&
          (uf !== 'RJ' || (mun.length > 0 && !mun.includes('rio de janeiro')));

        if (confirmedOtherCity) continue;

        const coreName = extractProjectCoreName(agg.nome);
        const normalizedTokens = extractSignificantTokens(agg.nome);

        rouanetIndex.push({
          pronac: agg.pronac,
          nome: agg.nome,
          coreName,
          normalizedTokens,
          brand: agg.brand,
          valorCaptado: Math.max(agg.totalValor, detail?.valor_captado ?? 0),
          municipio: detail?.municipio ?? 'Rio de Janeiro',
          ...(detail?.data_inicio ? { dataInicio: detail.data_inicio.slice(0, 10) } : {}),
          ...(detail?.data_termino ? { dataTermino: detail.data_termino.slice(0, 10) } : {}),
          ...(agg.latestRecibo ? { dataRecibo: agg.latestRecibo } : {}),
          doador: agg.doador,
        });

        // Emite como evento no catálogo apenas projetos CONFIRMADOS no município do Rio de Janeiro
        // e ainda vigentes (data_termino >= hoje)
        if (!detail) continue;
        const isRioCapital = uf === 'RJ' && mun.includes('rio de janeiro');
        if (!isRioCapital) continue;

        const dataTermino = detail.data_termino?.slice(0, 10);
        const dataInicio = detail.data_inicio?.slice(0, 10);
        if (dataTermino && dataTermino < todayISO) continue;

        // Filtra projetos que sejam apenas manutenção administrativa sem cara de programação cultural
        const lowerTitle = agg.nome.toLowerCase();
        if (/(plano quadrienal|plano plurianual|manutencao anual|reforma|restauro|acervo)/.test(lowerTitle)) {
          continue;
        }
        // Evita ruído de eventos de outras cidades com proponente sediado no RJ
        const combinedMeta = `${agg.nome} ${detail.resumo ?? ''}`;
        if (
          /(recife|salvador|sao paulo|porto alegre|belo horizonte|brasilia|curitiba|parintins|cachoeira|belem|fortaleza)/i.test(
            agg.nome,
          ) &&
          !isRioDeJaneiroEvent(combinedMeta)
        ) {
          continue;
        }

        const startDate =
          dataInicio && dataInicio >= '2026-11-01' ? dataInicio : todayISO;
        const endDate = dataTermino && dataTermino > startDate ? dataTermino : undefined;

        const valorFmt = Math.max(agg.totalValor, detail.valor_captado ?? 0).toLocaleString(
          'pt-BR',
          { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 },
        );
        const location = inferVenueAndNeighborhoodFromText(combinedMeta);
        const versalicUrl = `https://versalic.cultura.gov.br/#/projetos/${agg.pronac}`;

        events.push({
          id: `scraper-salic-${agg.pronac}`,
          title: agg.nome.slice(0, 140),
          subtitle: `PRONAC ${agg.pronac} · ${detail.segmento || 'Lei Rouanet'}`,
          brand: agg.brand,
          sponsorshipType: 'pontual',
          category: inferCategory(`${agg.nome} ${detail.segmento ?? ''} ${detail.resumo ?? ''}`, 'festival'),
          venueName:
            location.venueName === 'Rio de Janeiro'
              ? 'Rio de Janeiro (projeto incentivado)'
              : location.venueName,
          neighborhood: location.neighborhood,
          region: location.region === 'outra' ? 'centro-lapa' : location.region,
          startDate,
          ...(endDate ? { endDate } : {}),
          priceInfo: 'Projeto incentivado (Lei Rouanet)',
          description:
            (detail.resumo ?? '').slice(0, 280) ||
            'Projeto cultural aprovado e com captação oficial registrada no SALIC (MinC) no Rio de Janeiro.',
          url: versalicUrl,
          sponsorshipProofUrl: versalicUrl,
          tags: [agg.brand, 'lei rouanet', 'salic', `pronac ${agg.pronac}`],
          status: 'confirmado',
          certeza: 'confirmado',
          verifiedAt: nowISO,
          source: 'scraper',
          scrapedAt: nowISO,
          discoverySource: 'Lei Rouanet (SALIC)',
          discoverySources: ['Lei Rouanet (SALIC)'],
          sponsorshipEvidence: `Lei Rouanet (PRONAC ${agg.pronac}) — recibo oficial de ${agg.doador} (${valorFmt} captados${agg.latestRecibo ? `, último recibo ${agg.latestRecibo}` : ''}).`,
          pronac: agg.pronac,
          confidence: 'alta',
        });
      }

      const dedupedEvents = Array.from(
        new Map(events.map((e) => [slugify(e.id), e])).values(),
      );

      if (rouanetIndex.length > 0) {
        await writeSalicIndexCache({
          exportedAt: nowISO,
          entries: rouanetIndex,
        });
      }

      return {
        events: dedupedEvents,
        rouanetIndex,
        report: buildReport({
          sourceId: this.id,
          sourceName: this.name,
          brand: this.brand,
          group: this.group,
          method: this.method,
          windowDays: this.windowDays,
          startedAt,
          events: dedupedEvents,
          checkedCount: totalDonationsScanned,
          subSourceNotes: notes,
        }),
      };
    } catch (error) {
      return {
        events: [],
        rouanetIndex: [],
        report: buildReport({
          sourceId: this.id,
          sourceName: this.name,
          brand: this.brand,
          group: this.group,
          method: this.method,
          windowDays: this.windowDays,
          startedAt,
          events: [],
          errorMessage: error instanceof Error ? error.message : 'Erro ao consultar API SALIC',
        }),
      };
    }
  },
};
