'use client';

import { useEffect, useRef } from 'react';
import { Bookmark, CheckCircle2, Search, X } from 'lucide-react';
import type { CertaintyFilterMode, SearchFilters } from '@/lib/search';
import { countActiveFilters } from '@/lib/search';
import { CATEGORY_LABELS, REGION_LABELS, type EventCategory, type Venue } from '@/types/event';

interface SearchAndFiltersProps {
  filters: SearchFilters;
  onChange: (patch: Partial<SearchFilters>) => void;
  onReset: () => void;
  favoritesCount: number;
  selectedVenue?: Venue;
  resultCount: number;
  certaintyCounts: {
    confirmado: number;
    provavel: number;
    suposicao: number;
  };
}

const CATEGORIES = Object.entries(CATEGORY_LABELS) as Array<[EventCategory, string]>;
const REGIONS = Object.entries(REGION_LABELS).filter(([key]) => key !== 'outra') as Array<
  ['centro-lapa' | 'zona-sul' | 'barra-oeste', string]
>;

export function SearchAndFilters({
  filters,
  onChange,
  onReset,
  favoritesCount,
  selectedVenue,
  resultCount,
  certaintyCounts,
}: SearchAndFiltersProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const activeCount = countActiveFilters(filters);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.key === '/' && !isTyping) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const certaintyOptions: Array<{ id: CertaintyFilterMode; label: string; count?: number }> = [
    { id: 'all', label: 'Todos', count: certaintyCounts.confirmado + certaintyCounts.provavel },
    { id: 'only-confirmed', label: 'Só confirmados', count: certaintyCounts.confirmado },
    {
      id: 'include-assumptions',
      label: 'Incluir suposições',
      count: certaintyCounts.confirmado + certaintyCounts.provavel + certaintyCounts.suposicao,
    },
  ];

  return (
    <section className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-sm">
      <div className="mx-auto max-w-5xl px-4 py-3.5 sm:px-6">
        {/* Linha 1: Busca + Salvos */}
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]"
              strokeWidth={1.6}
            />
            <input
              ref={inputRef}
              type="search"
              value={filters.query}
              onChange={(e) => onChange({ query: e.target.value })}
              placeholder="Buscar por show, artista, teatro, bairro, PRONAC ou festival…"
              aria-label="Buscar eventos"
              className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-14 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] transition-colors focus:border-[var(--border-strong)] focus:bg-[var(--bg)] focus:outline-none"
            />
            {filters.query ? (
              <button
                type="button"
                onClick={() => onChange({ query: '' })}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                aria-label="Limpar busca"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 font-sans text-[11px] font-medium text-[var(--text-tertiary)] sm:inline-block">
                /
              </kbd>
            )}
          </div>

          <button
            type="button"
            onClick={() => onChange({ onlyFavorites: !filters.onlyFavorites })}
            aria-pressed={filters.onlyFavorites}
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition-colors whitespace-nowrap ${
              filters.onlyFavorites
                ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-white'
                : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Bookmark
              className="h-3.5 w-3.5"
              strokeWidth={1.7}
              fill={filters.onlyFavorites ? 'currentColor' : 'none'}
            />
            <span className="hidden sm:inline">Salvos</span>
            <span className="tabular-nums opacity-80">{favoritesCount}</span>
          </button>
        </div>

        {/* Linha 2: Filtro dedicado de Certeza + Marca + Tipo + Selects */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {/* Filtro dedicado: Certeza vs. Suposição */}
          <div
            className="inline-flex max-w-full h-8 items-center overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5"
            role="group"
            aria-label="Filtrar por nível de certeza"
          >
            {certaintyOptions.map((opt) => {
              const active = filters.certainty === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ certainty: opt.id })}
                  aria-pressed={active}
                  className={`inline-flex h-full shrink-0 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors whitespace-nowrap sm:px-2.5 sm:text-[12px] ${
                    active
                      ? 'bg-[var(--bg)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.id === 'only-confirmed' && (
                    <CheckCircle2 className="h-3 w-3 text-[var(--confirmed)]" strokeWidth={2} />
                  )}
                  <span>{opt.label}</span>
                  {typeof opt.count === 'number' && (
                    <span className="text-[10px] text-[var(--text-tertiary)] tabular-nums">
                      {opt.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Marca */}
          <div
            className="inline-flex max-w-full h-8 items-center overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5"
            role="group"
            aria-label="Filtrar por marca"
          >
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'claro', label: 'Claro' },
                { id: 'petrobras', label: 'Petrobras' },
              ] as const
            ).map((opt) => {
              const active = filters.brand === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ brand: opt.id })}
                  className={`inline-flex h-full items-center gap-1.5 rounded px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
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

          {/* Fixo vs Pontual */}
          <div
            className="inline-flex max-w-full h-8 items-center overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5"
            role="group"
            aria-label="Filtrar por tipo de patrocínio"
          >
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'fixo', label: 'Fixos' },
                { id: 'pontual', label: 'Pontuais' },
              ] as const
            ).map((opt) => {
              const active = filters.sponsorshipType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ sponsorshipType: opt.id })}
                  className={`inline-flex h-full items-center rounded px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--bg)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Categoria */}
          <select
            value={filters.category}
            onChange={(e) => onChange({ category: e.target.value as SearchFilters['category'] })}
            aria-label="Filtrar por categoria"
            className="h-8 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] focus:border-[var(--border-strong)] focus:outline-none"
          >
            <option value="all">Todas categorias</option>
            {CATEGORIES.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>

          {/* Período */}
          <select
            value={filters.period}
            onChange={(e) => onChange({ period: e.target.value as SearchFilters['period'] })}
            aria-label="Filtrar por período"
            className="h-8 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] focus:border-[var(--border-strong)] focus:outline-none"
          >
            <option value="all">Qualquer data</option>
            <option value="this-week">Esta semana</option>
            <option value="this-month">Este mês</option>
            <option value="next-90-days">Próximos 90 dias</option>
          </select>

          {/* Região */}
          <select
            value={filters.region}
            onChange={(e) => onChange({ region: e.target.value as SearchFilters['region'] })}
            aria-label="Filtrar por região"
            className="h-8 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] focus:border-[var(--border-strong)] focus:outline-none"
          >
            <option value="all">Toda a cidade</option>
            {REGIONS.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>

          {/* Ordenação */}
          <select
            value={filters.sort}
            onChange={(e) => onChange({ sort: e.target.value as SearchFilters['sort'] })}
            aria-label="Ordenar eventos"
            className="h-8 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] focus:border-[var(--border-strong)] focus:outline-none"
          >
            <option value="date">Por data</option>
            <option value="title">A–Z</option>
            <option value="venue">Por espaço</option>
          </select>

          {/* Chip de espaço selecionado */}
          {selectedVenue && (
            <button
              type="button"
              onClick={() => onChange({ venueId: '' })}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--text-primary)]"
            >
              <span className="truncate max-w-[160px]">{selectedVenue.name}</span>
              <X className="h-3 w-3 shrink-0" />
            </button>
          )}

          {/* Limpar e contagem */}
          <div className="ml-auto flex items-center gap-3 text-[12px]">
            {activeCount > 0 && (
              <button
                type="button"
                onClick={onReset}
                className="font-medium text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--text-primary)]"
              >
                Limpar ({activeCount})
              </button>
            )}
            <span className="text-[var(--text-tertiary)] tabular-nums">
              {resultCount} {resultCount === 1 ? 'evento' : 'eventos'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
