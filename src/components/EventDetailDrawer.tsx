'use client';

import { useEffect } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Calendar,
  MapPin,
  Pencil,
  Tag,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import { formatEventDateFull } from '@/lib/format';
import {
  BRAND_LABELS,
  CATEGORY_LABELS,
  REGION_LABELS,
  STATUS_LABELS,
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
          <div className="flex items-center gap-2">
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
        <div className="flex-1 overflow-y-auto px-6 py-6">
          <h2 className="text-[22px] font-semibold leading-[1.2] tracking-[-0.02em] text-[var(--text-primary)]">
            {event.title}
          </h2>
          {event.subtitle && (
            <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">{event.subtitle}</p>
          )}

          <dl className="mt-6 space-y-3.5 border-y border-[var(--border)] py-5 text-[13px]">
            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.6} />
              <div>
                <dt className="sr-only">Data</dt>
                <dd className="font-medium text-[var(--text-primary)] tabular-nums">
                  {formatEventDateFull(event.startDate, event.endDate)}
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
                <dt className="sr-only">Categoria e status</dt>
                <dd className="rounded bg-[var(--surface)] px-2 py-0.5 text-[12px] text-[var(--text-secondary)]">
                  {CATEGORY_LABELS[event.category]}
                </dd>
                <dd className="rounded border border-[var(--border)] px-2 py-0.5 text-[12px] text-[var(--text-secondary)]">
                  {STATUS_LABELS[event.status]}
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

          {(venue?.sponsorshipNote || event.sponsorshipEvidence || event.discoverySource || event.pronac) && (
            <div className="mt-5 space-y-1.5 rounded-md bg-[var(--surface)] p-3.5 text-[12px] leading-[1.5] text-[var(--text-secondary)]">
              <p>
                <span className="font-medium text-[var(--text-primary)]">Vínculo de patrocínio: </span>
                {event.sponsorshipEvidence ?? venue?.sponsorshipNote}
              </p>
              {event.discoverySource && (
                <p>
                  <span className="font-medium text-[var(--text-primary)]">Fonte: </span>
                  {event.discoverySource}
                </p>
              )}
              {event.pronac && (
                <p className="tabular-nums">
                  <span className="font-medium text-[var(--text-primary)]">Lei Rouanet (PRONAC): </span>
                  <a
                    href={`https://versalic.cultura.gov.br/#/projetos/${event.pronac}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-[var(--text-primary)]"
                  >
                    {event.pronac}
                  </a>
                </p>
              )}
            </div>
          )}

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
