'use client';

import { useEffect } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Calendar,
  CheckCircle2,
  Clock3,
  ExternalLink,
  HelpCircle,
  MapPin,
  Pencil,
  ShieldCheck,
  Tag,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import { mergeDiscoverySources, normalizeEventCertainty } from '@/lib/certainty';
import { formatEventDateFull, formatRioDateTime } from '@/lib/format';
import {
  BRAND_LABELS,
  CATEGORY_LABELS,
  CERTAINTY_DESCRIPTIONS,
  CERTAINTY_LABELS,
  REGION_LABELS,
  type CulturalEvent,
  type Venue,
} from '@/types/event';

interface EventDetailDrawerProps {
  event: CulturalEvent | null;
  venue?: Venue;
  isFavorite: boolean;
  onClose: () => void;
  onToggleFavorite: (id: string) => void;
  onEditManual: (event: CulturalEvent) => void;
  onDeleteManual: (event: CulturalEvent) => void;
}

export function EventDetailDrawer({
  event,
  venue,
  isFavorite,
  onClose,
  onToggleFavorite,
  onEditManual,
  onDeleteManual,
}: EventDetailDrawerProps) {
  useEffect(() => {
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (event) {
      document.addEventListener('keydown', handleEsc);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.removeEventListener('keydown', handleEsc);
      document.body.style.overflow = '';
    };
  }, [event, onClose]);

  if (!event) return null;

  const isClaro = event.brand === 'claro';
  const certeza = normalizeEventCertainty(event);
  const sources = mergeDiscoverySources(event.discoverySources, event.discoverySource);
  const proofUrl = event.sponsorshipProofUrl ?? (event.pronac ? `https://versalic.cultura.gov.br/#/projetos/${event.pronac}` : undefined);
  const verifiedTimestamp = event.verifiedAt ?? event.scrapedAt ?? event.discoveredAt ?? null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-black/25 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--bg)] shadow-2xl">
        {/* Topo */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: isClaro ? 'var(--claro-bg)' : 'var(--petrobras-bg)',
                color: isClaro ? 'var(--claro-text)' : 'var(--petrobras-text)',
              }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  backgroundColor: isClaro ? 'var(--claro)' : 'var(--petrobras)',
                }}
              />
              {BRAND_LABELS[event.brand]}
            </span>
            <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              {event.sponsorshipType === 'fixo' ? 'Patrocínio Fixo' : 'Evento Pontual'}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-tertiary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
            aria-label="Fechar detalhes"
          >
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>

        {/* Corpo */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-6">
          <h2 className="text-[22px] font-semibold leading-[1.2] tracking-[-0.02em] text-[var(--text-primary)]">
            {event.title}
          </h2>
          {event.subtitle && (
            <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">{event.subtitle}</p>
          )}

          {/* Bloco de Certeza & Verificação (obrigatório para distinguir fato vs. suposição) */}
          <div
            className={`mt-5 rounded-md border p-3.5 text-[12px] leading-[1.5] ${
              certeza === 'suposicao' ? 'border-dashed' : ''
            }`}
            style={{
              backgroundColor:
                certeza === 'confirmado'
                  ? 'var(--confirmed-bg)'
                  : certeza === 'provavel'
                    ? 'var(--probable-bg)'
                    : 'var(--assumption-bg)',
              borderColor:
                certeza === 'confirmado'
                  ? 'var(--confirmed-border)'
                  : certeza === 'provavel'
                    ? 'var(--probable-border)'
                    : 'var(--assumption-border)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em]"
                style={{
                  color:
                    certeza === 'confirmado'
                      ? 'var(--confirmed)'
                      : certeza === 'provavel'
                        ? 'var(--probable)'
                        : 'var(--assumption)',
                }}
              >
                {certeza === 'confirmado' && <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />}
                {certeza === 'provavel' && <Clock3 className="h-3.5 w-3.5" strokeWidth={2} />}
                {certeza === 'suposicao' && <HelpCircle className="h-3.5 w-3.5" strokeWidth={2} />}
                {CERTAINTY_LABELS[certeza]}
                {certeza === 'suposicao' && event.assumptionBaseYear
                  ? ` (ano-base ${event.assumptionBaseYear})`
                  : ''}
              </span>

              {verifiedTimestamp && (
                <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                  Verificado: {formatRioDateTime(verifiedTimestamp)}
                </span>
              )}
            </div>

            <p className="mt-1.5 text-[var(--text-secondary)]">
              {certeza === 'suposicao' && event.assumptionNote
                ? event.assumptionNote
                : CERTAINTY_DESCRIPTIONS[certeza]}
            </p>
            {event.availabilityNote && (
              <p className="mt-2 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)]">
                Status diário: {event.availabilityNote}
              </p>
            )}
          </div>

          <dl className="mt-5 space-y-3.5 border-y border-[var(--border)] py-5 text-[13px]">
            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.6} />
              <div>
                <dt className="sr-only">Data</dt>
                <dd className="font-medium text-[var(--text-primary)] tabular-nums">
                  {formatEventDateFull(event.startDate, event.endDate)}
                  {certeza === 'suposicao' ? ' (estimativa)' : ''}
                </dd>
                {event.timeLabel && (
                  <p className="mt-0.5 text-[12px] text-[var(--text-secondary)] tabular-nums">
                    {event.timeLabel}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.6} />
              <div>
                <dt className="sr-only">Local</dt>
                <dd className="font-medium text-[var(--text-primary)]">{event.venueName}</dd>
                <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                  {venue?.address ?? `${event.neighborhood} · ${REGION_LABELS[event.region]}`}
                </p>
              </div>
            </div>

            {event.priceInfo && (
              <div className="flex items-start gap-3">
                <Ticket className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.6} />
                <div>
                  <dt className="sr-only">Ingressos</dt>
                  <dd className="text-[var(--text-primary)]">{event.priceInfo}</dd>
                </div>
              </div>
            )}

            <div className="flex items-start gap-3">
              <Tag className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.6} />
              <div className="flex flex-wrap items-center gap-1.5">
                <dt className="sr-only">Categoria</dt>
                <dd className="rounded bg-[var(--surface)] px-2 py-0.5 text-[12px] text-[var(--text-secondary)]">
                  {CATEGORY_LABELS[event.category]}
                </dd>
                {event.source === 'manual' && (
                  <dd className="rounded border border-[var(--border-strong)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                    Adicionado por você
                  </dd>
                )}
              </div>
            </div>
          </dl>

          <div className="mt-5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
              Sobre o evento
            </h3>
            <p className="mt-2 text-[14px] leading-[1.6] text-[var(--text-secondary)]">
              {event.description}
            </p>
          </div>

          {/* Proveniência e Prova de Patrocínio */}
          <div className="mt-5 space-y-2 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5 text-[12px] leading-[1.55] text-[var(--text-secondary)]">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-primary)]">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.8} />
              Prova de patrocínio e fontes
            </p>

            {(event.sponsorshipEvidence || venue?.sponsorshipNote) && (
              <p>
                <span className="font-medium text-[var(--text-primary)]">Evidência: </span>
                {event.sponsorshipEvidence ?? venue?.sponsorshipNote}
              </p>
            )}

            {sources.length > 0 && (
              <p>
                <span className="font-medium text-[var(--text-primary)]">
                  {sources.length > 1 ? 'Fontes de descoberta: ' : 'Fonte de descoberta: '}
                </span>
                {sources.join(' · ')}
              </p>
            )}

            {event.pronac && (
              <p className="tabular-nums">
                <span className="font-medium text-[var(--text-primary)]">Lei Rouanet (PRONAC): </span>
                <a
                  href={`https://versalic.cultura.gov.br/#/projetos/${event.pronac}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)] underline underline-offset-2 hover:opacity-80"
                >
                  {event.pronac}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </p>
            )}

            {proofUrl && (
              <div className="pt-1">
                <a
                  href={proofUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)] underline underline-offset-4 hover:opacity-80"
                >
                  Abrir prova documental do patrocínio
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} />
                </a>
              </div>
            )}
          </div>

          {event.tags.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-1.5">
              {event.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--text-tertiary)]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Rodapé de ações */}
        <div className="border-t border-[var(--border)] px-6 py-4">
          <div className="flex items-center gap-2">
            <a
              href={event.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md bg-[var(--text-primary)] px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90"
            >
              Ver site / ingressos
              <ArrowUpRight className="h-4 w-4" strokeWidth={1.7} />
            </a>

            <button
              type="button"
              onClick={() => onToggleFavorite(event.id)}
              aria-pressed={isFavorite}
              className={`inline-flex h-10 items-center gap-1.5 rounded-md border px-3.5 text-[13px] font-medium transition-colors ${
                isFavorite
                  ? 'border-[var(--text-primary)] bg-[var(--surface)] text-[var(--text-primary)]'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Bookmark
                className="h-4 w-4"
                strokeWidth={1.6}
                fill={isFavorite ? 'currentColor' : 'none'}
              />
              {isFavorite ? 'Salvo' : 'Salvar'}
            </button>
          </div>

          {event.source === 'manual' && (
            <div className="mt-3 flex items-center justify-between pt-2 text-[12px]">
              <button
                type="button"
                onClick={() => onEditManual(event)}
                className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={1.6} />
                Editar evento
              </button>
              <button
                type="button"
                onClick={() => onDeleteManual(event)}
                className="inline-flex items-center gap-1.5 font-medium text-[var(--claro-text)] hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                Excluir
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
