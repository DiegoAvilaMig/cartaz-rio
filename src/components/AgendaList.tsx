'use client';

import { groupEventsByPeriod } from '@/lib/search';
import type { CulturalEvent } from '@/types/event';
import { EventRow } from './EventRow';

interface AgendaListProps {
  events: CulturalEvent[];
  favorites: Set<string>;
  onToggleFavorite: (id: string) => void;
  onSelectEvent: (event: CulturalEvent) => void;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
}

export function AgendaList({
  events,
  favorites,
  onToggleFavorite,
  onSelectEvent,
  onResetFilters,
  hasActiveFilters,
}: AgendaListProps) {
  if (events.length === 0) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-20 text-center sm:px-6">
        <p className="text-[15px] font-medium text-[var(--text-primary)]">
          Nenhum evento encontrado com esses filtros.
        </p>
        <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
          Tente buscar por outro artista, teatro ou período, ou limpe os filtros ativos.
        </p>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-5 inline-flex h-9 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface)]"
          >
            Limpar filtros
          </button>
        )}
      </div>
    );
  }

  const groups = groupEventsByPeriod(events);

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-4 sm:px-6">
      {groups.map((group) => (
        <section key={group.key} className="mb-10 last:mb-0">
          <div className="flex items-baseline justify-between border-b border-[var(--border-strong)] pb-2">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              {group.label}
            </h2>
            <span className="text-[12px] text-[var(--text-tertiary)] tabular-nums">
              {group.events.length} {group.events.length === 1 ? 'evento' : 'eventos'}
            </span>
          </div>

          <div>
            {group.events.map((event) => (
              <EventRow
                key={event.id}
                event={event}
                isFavorite={favorites.has(event.id)}
                onToggleFavorite={onToggleFavorite}
                onSelect={onSelectEvent}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
