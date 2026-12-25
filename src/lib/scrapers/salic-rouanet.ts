import type { Brand, CulturalEvent } from '@/types/event';
import { extractSignificantTokens } from './sponsorship-verifier';
import {
  buildReport,
  fetchWithTimeout,
  inferCategory,
  inferRegionFromText,
  JSON_HEADERS,
  mapWithConcurrency,
  slugify,
  type RouanetProjectEntry,
  type ScraperAdapter,
} from './types';

interface SalicProjectListItem {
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

interface SalicCaptacaoItem {
  cgccpf?: string;
  nome_doador?: string;
  valor?: number;
  data_recibo?: string;
}

interface SalicProjectDetail extends SalicProjectListItem {
  _embedded?: {
    captacoes?: SalicCaptacaoItem[];
  };
}

function matchSponsorFromCaptacoes(
  captacoes: SalicCaptacaoItem[] | undefined,
): { brand: Brand; doador: string; valor: number } | null {
  if (!Array.isArray(captacoes)) return null;
  for (const cap of captacoes) {
    const cnpj = (cap.cgccpf ?? '').replace(/\D/g, '');
    const doador = (cap.nome_doador ?? '').trim();
    const lower = doador.toLowerCase();

    if (cnpj.startsWith('33000167') || lower.includes('petroleo brasileiro') || lower.includes('petrobras')) {
      return { brand: 'petrobras', doador: doador || 'Petrobras S.A.', valor: cap.valor ?? 0 };
    }
    if (cnpj.startsWith('40432544') || /\bclaro\s+s\.?\s*a\b/.test(lower)) {
      return { brand: 'claro', doador: doador || 'Claro S.A.', valor: cap.valor ?? 0 };
    }
  }
  return null;
}

export const salicRouanetScraper: ScraperAdapter = {
  id: 'salic-rouanet',
  name: 'Lei Rouanet (SALIC / MinC)',
  brand: 'ambas',
  group: 'leis-incentivo',
  async run() {
    const startedAt = Date.now();
    try {
      const todayISO = new Date().toISOString().slice(0, 10);
      const listEndpoints = [
        'https://api.salic.cultura.gov.br/api/v1/projetos/?UF=RJ&ano_projeto=26&limit=40',
        'https://api.salic.cultura.gov.br/api/v1/projetos/?UF=RJ&ano_projeto=25&limit=40',
      ];

      const listResponses = await Promise.allSettled(
        listEndpoints.map(async (url) => {
          const res = await fetchWithTimeout(url, JSON_HEADERS, 8000);
          if (!res.ok) return [];
          const json = (await res.json()) as { _embedded?: { projetos?: SalicProjectListItem[] } };
          return json._embedded?.projetos ?? [];
        }),
      );

      const allProjects: SalicProjectListItem[] = [];
      for (const r of listResponses) {
        if (r.status === 'fulfilled') allProjects.push(...r.value);
      }

      const rioProjects = allProjects.filter((p) => {
        const mun = (p.municipio ?? '').toLowerCase();
        const isRio = mun.includes('rio de janeiro');
        const active = !p.data_termino || p.data_termino >= todayISO;
        return isRio && active;
      });

      // Prioriza projetos que já tenham valor captado (>0) ou mencionem Petrobras/Claro no nome
      const candidates = rioProjects
        .filter((p) => {
          const n = (p.nome ?? '').toLowerCase();
          return (p.valor_captado ?? 0) > 0 || n.includes('petrobras') || n.includes('teatro claro');
        })
        .sort((a, b) => (b.valor_captado ?? 0) - (a.valor_captado ?? 0))
        .slice(0, 16);

      const nowISO = new Date().toISOString();
      const events: CulturalEvent[] = [];
      const rouanetIndex: RouanetProjectEntry[] = [];

      await mapWithConcurrency(candidates, 8, async (proj) => {
        try {
          const detailRes = await fetchWithTimeout(
            `https://api.salic.cultura.gov.br/api/v1/projetos/${proj.PRONAC}`,
            JSON_HEADERS,
            6500,
          );
          if (!detailRes.ok) return;
          const detail = (await detailRes.json()) as SalicProjectDetail;

          const captacaoHit = matchSponsorFromCaptacoes(detail._embedded?.captacoes);
          const nameLower = (detail.nome ?? '').toLowerCase();
          const brand: Brand | null =
            captacaoHit?.brand ??
            (nameLower.includes('petrobras')
              ? 'petrobras'
              : nameLower.includes('teatro claro')
                ? 'claro'
                : null);

          if (!brand) return;

          const title = (detail.nome ?? '').trim();
          if (!title) return;

          const startDate =
            detail.data_inicio && detail.data_inicio >= '2026-11-01'
              ? detail.data_inicio.slice(0, 10)
              : todayISO;
          const endDate =
            detail.data_termino && detail.data_termino > startDate
              ? detail.data_termino.slice(0, 10)
              : undefined;

          rouanetIndex.push({
            pronac: detail.PRONAC,
            nome: title,
            normalizedTokens: extractSignificantTokens(title),
            brand,
            valorCaptado: detail.valor_captado ?? 0,
            municipio: detail.municipio ?? 'Rio de Janeiro',
          });

          const valueFormatted = (detail.valor_captado ?? 0).toLocaleString('pt-BR', {
            style: 'currency',
            currency: 'BRL',
            maximumFractionDigits: 0,
          });

          const evidence = captacaoHit
            ? `Lei Rouanet (PRONAC ${detail.PRONAC}) — captação confirmada de ${captacaoHit.doador} (${valueFormatted} captados no projeto).`
            : `Lei Rouanet (PRONAC ${detail.PRONAC}) — vínculo direto com ${brand === 'petrobras' ? 'Petrobras' : 'Claro'}.`;

          const region = inferRegionFromText(`${title} ${detail.resumo ?? ''}`);

          events.push({
            id: `scraper-salic-${detail.PRONAC}`,
            title: title.slice(0, 140),
            subtitle: `PRONAC ${detail.PRONAC} · ${detail.segmento || 'Lei Rouanet'}`,
            brand,
            sponsorshipType: 'pontual',
            category: inferCategory(`${title} ${detail.segmento ?? ''} ${detail.resumo ?? ''}`, 'festival'),
            venueName: 'Rio de Janeiro (projeto incentivado)',
            neighborhood: 'Rio de Janeiro',
            region: region === 'outra' ? 'centro-lapa' : region,
            startDate,
            ...(endDate ? { endDate } : {}),
            priceInfo: 'Projeto incentivado (Lei Rouanet)',
            description: (detail.resumo ?? '').slice(0, 280) || 'Projeto aprovado e captado via Lei Rouanet no Rio de Janeiro.',
            url: `https://versalic.cultura.gov.br/#/projetos/${detail.PRONAC}`,
            tags: [brand, 'lei rouanet', 'salic', `pronac ${detail.PRONAC}`],
            status: 'confirmado',
            source: 'scraper',
            scrapedAt: nowISO,
            discoverySource: 'Lei Rouanet (SALIC)',
            sponsorshipEvidence: evidence,
            pronac: detail.PRONAC,
            confidence: 'alta',
          });
        } catch {
          // ignora timeout pontual de projeto
        }
      });

      return {
        events: Array.from(new Map(events.map((e) => [slugify(e.id), e])).values()),
        rouanetIndex,
        report: buildReport(
          this.id,
          this.name,
          this.brand,
          this.group,
          startedAt,
          events,
          undefined,
          rioProjects.length,
        ),
      };
    } catch (error) {
      return {
        events: [],
        rouanetIndex: [],
        report: buildReport(
          this.id,
          this.name,
          this.brand,
          this.group,
          startedAt,
          [],
          error instanceof Error ? error.message : 'Erro ao consultar API SALIC',
        ),
      };
    }
  },
};
