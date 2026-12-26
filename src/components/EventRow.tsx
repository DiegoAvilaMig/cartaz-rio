'use client';

import { Bookmark, CheckCircle2, Clock3, HelpCircle } from 'lucide-react';
import { normalizeEventCertainty } from '@/lib/certainty';
import { formatEventDateCompact } from '@/lib/format';
import {
  BRAND_LABELS,
  CATEGORY_LABELS,
  CERTAINTY_LABELS,
  type CulturalEvent,
} from '@/types/event';

interface EventRowProps {
  event: CulturalEvent;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onSelect: (event: CulturalEvent) => void;
}

export function EventRow({
  event,
  isFavorite,
  onToggleFavorite,
  onSelect,
}: EventRowProps) {
  const dateParts = formatEventDateCompact(event.startDate, event.endDate);
  const isClaro = event.brand === 'claro';
  const certeza = normalizeEventCertainty(event);
  const isAssumption = certeza === 'suposicao';
  const isConfirmed = certeza === 'confirmado';

  return (
    <div
      className={`group relative flex items-start gap-4 border-b border-[var(--border)] px-1 py-4 transition-colors hover:bg-[var(--surface-hover)] sm:items-center sm:gap-6 sm:px-2 ${
        isAssumption ? 'opacity-80 hover:opacity-100' : ''
      }`}
    >
      {/* Área clicável da linha */}
      <button
        type="button"
        onClick={() => onSelect(event)}
        className="flex min-w-0 flex-1 flex-col gap-1.5 text-left sm:flex-row sm:items-center sm:gap-6"
      >
        {/* Coluna de Data (tabular) */}
        <div className="flex shrink-0 items-baseline gap-2 sm:w-28 sm:flex-col sm:gap-0.5 tabular-nums">
          <span
            className={`text-[13px] font-semibold tracking-[-0.01em] whitespace-nowrap ${
              isAssumption ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
            }`}
          >
            {dateParts.primary}
          </span>
          <span className="text-[12px] text-[var(--text-tertiary)] whitespace-nowrap">
            {isAssumption ? `est. · ${dateParts.secondary}` : dateParts.secondary}
          </span>
        </div>

        {/* Conteúdo central */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              className={`text-[15px] leading-[1.35] group-hover:underline group-hover:underline-offset-4 ${
                isConfirmed
                  ? 'font-semibold text-[var(--text-primary)]'
                  : isAssumption
                    ? 'font-normal text-[var(--text-secondary)]'
                    : 'font-medium text-[var(--text-primary)]'
              }`}
            >
              {event.title}
            </h3>

            {/* Badge claro de certeza */}
            {isConfirmed && (
              <span
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.05em] whitespace-nowrap border"
                style={{
                  backgroundColor: 'var(--confirmed-bg)',
                  color: 'var(--confirmed)',
                  borderColor: 'var(--confirmed-border)',
                }}
              >
                <CheckCircle2 className="h-2.5 w-2.5" strokeWidth={2.2} />
                {CERTAINTY_LABELS.confirmado}
              </span>
            )}

            {certeza === 'provavel' && (
              <span
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.05em] whitespace-nowrap border"
                style={{
                  backgroundColor: 'var(--probable-bg)',
                  color: 'var(--probable)',
                  borderColor: 'var(--probable-border)',
                }}
                title="Evento na agenda carioca com forte indício de patrocínio em verificação documental"
              >
                <Clock3 className="h-2.5 w-2.5" strokeWidth={2.1} />
                {CERTAINTY_LABELS.provavel}
              </span>
            )}

            {isAssumption && (
              <span
                className="inline-flex items-center gap-1 rounded border border-dashed px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.05em] whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--assumption-bg)',
                  color: 'var(--assumption)',
                  borderColor: 'var(--assumption-border)',
                }}
                title={
                  event.assumptionNote ??
                  'Previsão baseada em edições anteriores; edição atual ainda não confirmada.'
                }
              >
                <HelpCircle className="h-2.5 w-2.5" strokeWidth={2} />
                Suposição{event.assumptionBaseYear ? ` · base ${event.assumptionBaseYear}` : ''}
              </span>
            )}

            {event.isNewToday && (
              <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] bg-[var(--surface)] text-[var(--text-primary)] border border-[var(--border-strong)]">
                Novo
              </span>
            )}

            {event.availabilityStatus && event.availabilityStatus !== 'ativo' && (
              <span
                className="rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.05em] whitespace-nowrap"
                style={{
                  backgroundColor:
                    event.availabilityStatus === 'cancelado'
                      ? 'var(--claro-bg)'
                      : 'var(--blocked-bg)',
                  borderColor:
                    event.availabilityStatus === 'cancelado'
                      ? '#fecaca'
                      : 'var(--blocked-border)',
                  color:
                    event.availabilityStatus === 'cancelado'
                      ? 'var(--claro-text)'
                      : 'var(--blocked)',
                }}
                title={event.availabilityNote}
              >
                {event.availabilityStatus === 'cancelado'
                  ? 'Cancelado'
                  : event.availabilityStatus === 'adiado'
                    ? 'Adiado'
                    : 'Esgotado'}
              </span>
            )}
          </div>

          <p className="mt-0.5 text-[13px] leading-[1.45] text-[var(--text-secondary)]">
            {event.subtitle ? `${event.subtitle} · ` : ''}
            <span className="text-[var(--text-primary)]">{event.venueName}</span>
            <span className="text-[var(--text-tertiary)]"> — {event.neighborhood}</span>
            {event.timeLabel ? (
              <span className="text-[var(--text-tertiary)] tabular-nums"> · {event.timeLabel}</span>
            ) : null}
          </p>

          {isAssumption && event.assumptionNote && (
            <p className="mt-1 text-[11px] leading-[1.4] text-[var(--text-tertiary)]">
              {event.assumptionNote}
            </p>
          )}
        </div>

        {/* Metadados / Badges à direita */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 pt-0.5 sm:justify-end sm:pt-0">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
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

          <span className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--text-secondary)] whitespace-nowrap">
            {event.sponsorshipType === 'fixo' ? 'Fixo' : 'Pontual'}
          </span>

          <span className="hidden rounded bg-[var(--surface)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] lg:inline-block whitespace-nowrap">
            {CATEGORY_LABELS[event.category]}
          </span>
        </div>
      </button>

      {/* Favoritar */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite(event.id);
        }}
        aria-label={isFavorite ? `Remover ${event.title} dos salvos` : `Salvar ${event.title}`}
        aria-pressed={isFavorite}
        className={`shrink-0 rounded-md p-2 transition-colors ${
          isFavorite
            ? 'text-[var(--text-primary)]'
            : 'text-[var(--text-tertiary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Bookmark
          className="h-4 w-4"
          strokeWidth={1.6}
          fill={isFavorite ? 'currentColor' : 'none'}
        />
      </button>
    </div>
  );
}
