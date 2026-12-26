import { getRioTodayISO } from '@/lib/date-parser';
import type {
  CulturalEvent,
  EventAvailabilityStatus,
  SyncSourceReport,
} from '@/types/event';
import {
  BROWSER_HEADERS,
  buildReport,
  fetchWithTimeout,
  mapWithConcurrency,
  stripHtml,
} from './types';

export interface AvailabilityCheckResult {
  status: EventAvailabilityStatus;
  note?: string;
}

export interface HealthCheckBatchResult {
  updatesById: Map<string, Partial<CulturalEvent>>;
  report: SyncSourceReport;
  verifiedCount: number;
  flaggedCount: number;
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Analisa texto visível de página de evento/bilheteria para sinais explícitos
 * de cancelamento, adiamento ou esgotamento de ingressos.
 */
export function detectAvailabilityFromText(rawText: string): AvailabilityCheckResult {
  if (!rawText) return { status: 'ativo' };
  const text = normalizeText(rawText);

  if (
    /\b(evento cancelado|show cancelado|espetaculo cancelado|sessao cancelada|apresentacao cancelada|foi cancelado|foi cancelada|cancelamento oficial)\b/.test(
      text,
    )
  ) {
    return {
      status: 'cancelado',
      note: 'Aviso de cancelamento detectado na verificação diária — confira na fonte oficial.',
    };
  }

  if (
    /\b(evento adiado|show adiado|espetaculo adiado|sessao adiada|foi adiado|foi adiada|transferido para nova data|nova data em breve)\b/.test(
      text,
    )
  ) {
    return {
      status: 'adiado',
      note: 'Sinal de adiamento / nova data detectado na verificação diária.',
    };
  }

  if (
    /\b(ingressos esgotados|lote esgotado|sold out|sessao esgotada|lotacao esgotada|todos os ingressos foram vendidos)\b/.test(
      text,
    )
  ) {
    return {
      status: 'esgotado',
      note: 'Ingressos marcados como esgotados na verificação diária.',
    };
  }

  return { status: 'ativo' };
}

function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate(),
  ).padStart(2, '0')}`;
}

function pickCheckableUrl(ev: CulturalEvent): string | null {
  const candidates = [ev.url, ev.sponsorshipProofUrl].filter(
    (u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u),
  );
  // Pula shotgun.live (Vercel Checkpoint 429) priorizando a prova oficial alternativa se houver
  for (const url of candidates) {
    if (!/shotgun\.live/i.test(url)) {
      return url;
    }
  }
  return null;
}

function isDirectEventLink(url: string): boolean {
  return /(sympla\.com\.br\/evento\/|bileto\.sympla\.com\.br\/event\/|uhuu\.com\/evento\/|eventim\.com\.br\/event\/)/i.test(
    url,
  );
}

/**
 * Checa disponibilidade dos próximos eventos (próximos 14 dias, não-suposições)
 * para garantir que continuam ativos e sem sinais de cancelamento/adiamento/esgotamento.
 */
export async function verifyUpcomingEventsHealth(
  events: CulturalEvent[],
  now: Date = new Date(),
): Promise<HealthCheckBatchResult> {
  const startedAt = Date.now();
  const todayISO = getRioTodayISO(now);
  const horizonISO = addDaysISO(todayISO, 14);
  const nowISO = now.toISOString();

  const targets = events
    .filter((ev) => {
      if (ev.certeza === 'suposicao') return false;
      const end = ev.endDate ?? ev.startDate;
      return ev.startDate <= horizonISO && end >= todayISO;
    })
    .map((ev) => ({ ev, checkUrl: pickCheckableUrl(ev) }))
    .filter((entry): entry is { ev: CulturalEvent; checkUrl: string } => entry.checkUrl !== null)
    .slice(0, 20);

  const updatesById = new Map<string, Partial<CulturalEvent>>();
  let verifiedCount = 0;
  let flaggedCount = 0;
  const flaggedNotes: string[] = [];

  await mapWithConcurrency(targets, 5, async ({ ev, checkUrl }) => {
    try {
      const res = await fetchWithTimeout(checkUrl, BROWSER_HEADERS, 5000);

      if (res.status === 404 || res.status === 410) {
        if (isDirectEventLink(checkUrl)) {
          flaggedCount += 1;
          flaggedNotes.push(`${ev.title}: HTTP ${res.status}`);
          updatesById.set(ev.id, {
            verifiedAt: nowISO,
            availabilityNote: `Link oficial retornou HTTP ${res.status} na verificação diária — confira na bilheteria.`,
          });
        }
        return;
      }

      if (!res.ok) return;

      const html = await res.text();
      const text = stripHtml(html).slice(0, 3500);
      const check = detectAvailabilityFromText(text);
      verifiedCount += 1;

      if (check.status !== 'ativo') {
        flaggedCount += 1;
        flaggedNotes.push(`${ev.title}: ${check.status}`);
        updatesById.set(ev.id, {
          verifiedAt: nowISO,
          availabilityStatus: check.status,
          availabilityNote: check.note,
        });
      } else {
        updatesById.set(ev.id, {
          verifiedAt: nowISO,
          availabilityStatus: 'ativo',
          availabilityNote: undefined,
        });
      }
    } catch {
      // Timeout ou bloqueio transitório — não marca como cancelado sem prova
    }
  });

  const report = buildReport({
    sourceId: 'event-health-check',
    sourceName: 'Verificação diária de eventos',
    brand: 'ambas',
    group: 'bilheterias',
    startedAt,
    events: new Array(verifiedCount).fill(null) as unknown as CulturalEvent[],
    method: 'HTML availability check',
    windowDays: 14,
    checkedCount: targets.length,
    statusOverride: targets.length === 0 ? 'empty' : verifiedCount > 0 ? 'ok' : 'empty',
    subSourceNotes: [
      `${verifiedCount}/${targets.length} links confirmados no ar`,
      ...(flaggedNotes.length > 0
        ? [`Alertas (${flaggedCount}): ${flaggedNotes.slice(0, 3).join('; ')}`]
        : ['Nenhum cancelamento ou adiamento detectado']),
    ],
  });
  report.foundCount = verifiedCount;
  report.addedCount = 0;

  return {
    updatesById,
    report,
    verifiedCount,
    flaggedCount,
  };
}
