import {
  SPC_2026_PDF_URL,
  SPC_2026_PORTAL_URL,
  SPC_2026_RJ_PROJECTS,
} from '@/data/spc-2026-rj';
import type { CulturalEvent } from '@/types/event';
import { extractProjectCoreName, extractSignificantTokens } from './sponsorship-verifier';
import {
  BROWSER_HEADERS,
  buildReport,
  detectWafBlock,
  fetchWithTimeout,
  type ScraperAdapter,
  type SpcProjectEntry,
} from './types';

export const spcPetrobrasScraper: ScraperAdapter = {
  id: 'spc-petrobras',
  name: 'Seleção Petrobras Cultural (PDF oficial)',
  brand: 'petrobras',
  group: 'leis-incentivo',
  method: 'PDF / HTML',
  windowDays: 365,
  async run() {
    const startedAt = Date.now();
    const nowISO = new Date().toISOString();
    const notes: string[] = [];

    const spcIndex: SpcProjectEntry[] = SPC_2026_RJ_PROJECTS.map((proj) => ({
      id: proj.id,
      title: proj.title,
      proponente: proj.proponente,
      coreName: extractProjectCoreName(proj.title),
      normalizedTokens: extractSignificantTokens(proj.title),
      modality: proj.modality,
      segmento: proj.segmento,
      proofUrl: SPC_2026_PDF_URL,
    }));

    let livePdfCount = 0;
    let livePortalError: string | undefined;
    let httpStatus: number | undefined;

    try {
      const res = await fetchWithTimeout(SPC_2026_PORTAL_URL, BROWSER_HEADERS, 12000);
      httpStatus = res.status;
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        livePortalError = detectWafBlock(res.status, txt) ?? `HTTP ${res.status}`;
      } else {
        const html = await res.text();
        const pdfMatches = Array.from(
          new Set(html.match(/https?:\/\/petrobras\.com\.br\/documents\/[^"'\s<>]+\.pdf/gi) ?? []),
        );
        livePdfCount = pdfMatches.length;
        notes.push(
          `Portal oficial verificado (${livePdfCount} PDFs ativos; ${SPC_2026_RJ_PROJECTS.length} projetos RJ indexados do SPC 2026)`,
        );
      }
    } catch (err) {
      livePortalError = err instanceof Error ? err.message : 'Timeout no portal Petrobras Cultural';
    }

    // Projetos RJ do PDF oficial SPC 2026: patrocínio selecionado oficialmente em 15/12/2026,
    // mas conforme pág. 2 do PDF, início a partir de maio/2027 após assinatura de contrato -> "provavel"
    // até que datas específicas de apresentações sejam divulgadas.
    const events: CulturalEvent[] = SPC_2026_RJ_PROJECTS.filter((p) => p.featuredInAgenda).map(
      (proj) => ({
        id: `scraper-spc2026-${proj.id}`,
        title: `${proj.title} (Seleção Petrobras Cultural)`,
        subtitle: `${proj.modality} · Proponente: ${proj.proponente}`,
        brand: 'petrobras',
        sponsorshipType: 'pontual',
        category: proj.category,
        venueName: proj.venueHint ?? 'Rio de Janeiro — Diversos palcos',
        neighborhood: proj.neighborhoodHint ?? 'Rio de Janeiro',
        region: proj.regionHint ?? 'centro-lapa',
        startDate: '2027-05-15',
        priceInfo: 'Programação a ser anunciada a partir de maio/2027',
        description: `Projeto do RJ contemplado no resultado oficial da Seleção Petrobras Cultural 2026 (R$ 270 mi, 140 projetos via Lei Rouanet/Audiovisual). Conforme regulamento (pág. 2), atividades poderão iniciar a partir de maio de 2027 após contratação.`,
        url: SPC_2026_PDF_URL,
        sponsorshipProofUrl: SPC_2026_PDF_URL,
        tags: ['petrobras', 'seleção petrobras cultural', 'lei rouanet', proj.segmento.toLowerCase()],
        status: 'confirmado',
        certeza: 'provavel',
        verifiedAt: nowISO,
        source: 'scraper',
        scrapedAt: nowISO,
        discoverySource: 'Seleção Petrobras Cultural 2026 (PDF oficial)',
        discoverySources: ['Seleção Petrobras Cultural 2026 (PDF oficial)'],
        sponsorshipEvidence: `Consta no PDF oficial de selecionados da Seleção Petrobras Cultural 2026 (divulgado em 15/12/2026); aguardando publicação das datas individuais a partir de maio/2027.`,
        confidence: 'alta',
      }),
    );

    return {
      events,
      spcIndex,
      report: buildReport({
        sourceId: this.id,
        sourceName: this.name,
        brand: this.brand,
        group: this.group,
        method: this.method,
        windowDays: this.windowDays,
        startedAt,
        events,
        httpStatus,
        checkedCount: SPC_2026_RJ_PROJECTS.length + livePdfCount,
        ...(livePortalError
          ? { subSourceNotes: [`Aviso na checagem online: ${livePortalError}; índice SPC 2026 preservado`] }
          : { subSourceNotes: notes }),
      }),
    };
  },
};
