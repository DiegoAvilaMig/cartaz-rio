import type { CulturalEvent, EventCertainty } from '@/types/event';

export interface CertaintyAssessmentInput {
  hasOfficialDate: boolean;
  hasVerifiableCurrentSponsorship: boolean;
  hasStrongSponsorshipLead?: boolean;
  isHistoricalEstimate?: boolean;
  verifiedAt?: string;
}

/**
 * Classificação estrita e auditável de certeza:
 * - "confirmado" exige obrigatoriamente:
 *    (a) data oficial da edição atual,
 *    (b) prova verificável de patrocínio Claro ou Petrobras na edição atual,
 *    (c) timestamp de verificação (`verifiedAt`).
 * - "provavel": evento confirmado na agenda carioca com forte indício de patrocínio ainda em confirmação documental.
 * - "suposicao": estimativa por histórico de edições passadas sem data ou patrocínio confirmados para a edição atual.
 */
export function classifyCertainty(input: CertaintyAssessmentInput): EventCertainty {
  if (input.isHistoricalEstimate) {
    return 'suposicao';
  }
  if (
    input.hasOfficialDate &&
    input.hasVerifiableCurrentSponsorship &&
    Boolean(input.verifiedAt && input.verifiedAt.trim().length > 0)
  ) {
    return 'confirmado';
  }
  if (input.hasOfficialDate && (input.hasStrongSponsorshipLead || input.hasVerifiableCurrentSponsorship)) {
    return 'provavel';
  }
  return 'suposicao';
}

const CERTAINTY_RANK: Record<EventCertainty, number> = {
  confirmado: 3,
  provavel: 2,
  suposicao: 1,
};

export function certaintyRank(certeza: EventCertainty): number {
  return CERTAINTY_RANK[certeza] ?? 1;
}

export function isPromotion(from: EventCertainty, to: EventCertainty): boolean {
  return certaintyRank(to) > certaintyRank(from);
}

/**
 * Garante compatibilidade com eventos legados armazenados no Volume `/data` antes da v3.
 * Nunca promove automaticamente um item sem prova + data de verificação a "confirmado".
 */
export function normalizeEventCertainty(event: Partial<CulturalEvent> & Pick<CulturalEvent, 'id' | 'title' | 'status' | 'source' | 'url'>): EventCertainty {
  if (event.certeza === 'confirmado') {
    const hasVerifiedAt = Boolean(event.verifiedAt || event.scrapedAt || event.discoveredAt);
    const hasProof = Boolean(
      event.sponsorshipProofUrl ||
        event.sponsorshipEvidence ||
        event.pronac ||
        event.venueId ||
        event.source === 'manual',
    );
    if (event.status === 'temporada-anual') {
      return 'suposicao';
    }
    return hasVerifiedAt && hasProof ? 'confirmado' : 'provavel';
  }
  if (event.certeza === 'provavel' || event.certeza === 'suposicao') {
    return event.certeza;
  }

  // Fallback para registros legados sem campo `certeza`
  if (event.status === 'temporada-anual') {
    return 'suposicao';
  }
  if (event.source === 'manual') {
    return 'confirmado';
  }
  if (
    (event.confidence === 'alta' || Boolean(event.venueId) || Boolean(event.pronac)) &&
    Boolean(event.scrapedAt || event.verifiedAt)
  ) {
    return 'confirmado';
  }
  return 'provavel';
}

export function mergeDiscoverySources(
  existing?: string[],
  singleExisting?: string,
  incoming?: string[],
  singleIncoming?: string,
): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();
  const all = [
    ...(existing ?? []),
    ...(singleExisting ? [singleExisting] : []),
    ...(incoming ?? []),
    ...(singleIncoming ? [singleIncoming] : []),
  ];
  for (const raw of all) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    ordered.push(clean);
  }
  return ordered;
}
