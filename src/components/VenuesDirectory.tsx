'use client';

import { useState } from 'react';
import { ArrowUpRight, MapPin } from 'lucide-react';
import { BRAND_LABELS, type CulturalEvent, type Venue } from '@/types/event';

interface VenuesDirectoryProps {
  venues: Venue[];
  events: CulturalEvent[];
  onFilterByVenue: (venueId: string) => void;
}

export function VenuesDirectory({
  venues,
  events,
  onFilterByVenue,
}: VenuesDirectoryProps) {
  const [brandFilter, setBrandFilter] = useState<'all' | 'claro' | 'petrobras'>('all');

  const countByVenue = new Map<string, number>();
  for (const ev of events) {
    if (ev.venueId) {
      countByVenue.set(ev.venueId, (countByVenue.get(ev.venueId) ?? 0) + 1);
    }
  }

  const filtered = venues.filter((v) =>
    brandFilter === 'all' ? true : v.brand === brandFilter,
  );

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Espaços com patrocínio fixo
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Teatros, museus e orquestras no Rio de Janeiro monitorados todos os dias às 07:00.
          </p>
        </div>

        <div
          className="inline-flex rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5"
          role="group"
          aria-label="Filtrar espaços por marca"
        >
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'claro', label: 'Claro' },
              { id: 'petrobras', label: 'Petrobras' },
            ] as const
          ).map((opt) => {
            const active = brandFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBrandFilter(opt.id)}
                className={`inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-[12px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--bg)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.id === 'claro' && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--claro)]" />
                )}
                {opt.id === 'petrobras' && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--petrobras)]" />
                )}
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="divide-y divide-[var(--border)]">
        {filtered.map((venue) => {
          const isClaro = venue.brand === 'claro';
          const count = countByVenue.get(venue.id) ?? 0;

          return (
            <article
              key={venue.id}
              className="flex flex-col gap-4 py-6 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                    {venue.name}
                  </h3>
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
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
                    {BRAND_LABELS[venue.brand]}
                  </span>
                </div>

                <p className="mt-1.5 flex items-start gap-1.5 text-[13px] text-[var(--text-secondary)]">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.6} />
                  <span>{venue.address}</span>
                </p>

                <p className="mt-2 text-[13px] leading-[1.55] text-[var(--text-secondary)]">
                  {venue.description}
                </p>
                <p className="mt-1.5 text-[12px] text-[var(--text-tertiary)]">
                  {venue.sponsorshipNote}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                <button
                  type="button"
                  onClick={() => onFilterByVenue(venue.id)}
                  className="inline-flex h-8 items-center rounded-md bg-[var(--text-primary)] px-3 text-[12px] font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap tabular-nums"
                >
                  Ver agenda ({count})
                </button>
                <a
                  href={venue.ticketsUrl ?? venue.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] px-3 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  Site oficial
                  <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                </a>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
