'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { SYNC_GROUP_LABELS, type SyncMetadata, type SyncSourceGroup } from '@/types/event';
import { formatRioDateTime } from '@/lib/format';

export type ActiveTab = 'agenda' | 'espacos' | 'calendario';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  totalEvents: number;
  venuesCount: number;
  syncMeta: SyncMetadata;
  isSyncing: boolean;
  onSyncNow: () => void;
  onOpenNewEvent: () => void;
}

const TABS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'agenda', label: 'Agenda' },
  { id: 'espacos', label: 'Espaços Fixos' },
  { id: 'calendario', label: 'Calendário' },
];

export function Header({
  activeTab,
  onTabChange,
  totalEvents,
  venuesCount,
  syncMeta,
  isSyncing,
  onSyncNow,
  onOpenNewEvent,
}: HeaderProps) {
  const [syncOpen, setSyncOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setSyncOpen(false);
      }
    }
    if (syncOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [syncOpen]);

  const okSources = syncMeta.sources.filter((s) => s.status === 'ok').length;
  const errorSources = syncMeta.sources.filter((s) => s.status === 'error').length;

  return (
    <header className="border-b border-[var(--border)] bg-[var(--bg)]">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="flex h-16 items-center justify-between gap-4">
          {/* Identidade */}
          <div className="flex min-w-0 items-baseline gap-2.5">
            <button
              type="button"
              onClick={() => onTabChange('agenda')}
              className="text-left text-[17px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] whitespace-nowrap"
            >
              Cartaz Rio
            </button>
            <span className="hidden items-center gap-1.5 text-[12px] text-[var(--text-tertiary)] sm:inline-flex whitespace-nowrap">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--claro)]" />
              Claro
              <span className="text-[var(--border-strong)]">·</span>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--petrobras)]" />
              Petrobras
            </span>
          </div>

          {/* Ações */}
          <div className="flex items-center gap-2">
            {/* Sync automático diário */}
            <div className="relative" ref={popoverRef}>
              <button
                type="button"
                onClick={() => setSyncOpen((prev) => !prev)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
                aria-expanded={syncOpen}
                title="Status da atualização automática diária às 07h"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-[var(--text-primary)]' : ''}`}
                  strokeWidth={1.6}
                />
                <span className="hidden md:inline tabular-nums">
                  {isSyncing ? 'Atualizando…' : 'Sync 07h'}
                </span>
                {!isSyncing && syncMeta.newEventsCount > 0 && (
                  <span className="rounded bg-[var(--petrobras-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--petrobras-text)] tabular-nums">
                    +{syncMeta.newEventsCount}
                  </span>
                )}
              </button>

              {syncOpen && (
                <div className="absolute right-0 z-40 mt-2 w-80 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4 shadow-lg">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                        Atualização automática diária
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-[12px] text-[var(--text-secondary)]">
                        <Clock className="h-3 w-3" strokeWidth={1.6} />
                        Todo dia às 07:00 (horário de Brasília)
                      </p>
                    </div>
                  </div>

                  <dl className="mt-3 space-y-1 border-y border-[var(--border)] py-2.5 text-[12px] tabular-nums">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-tertiary)]">Última busca</dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {formatRioDateTime(syncMeta.lastSyncAt)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-tertiary)]">Próxima agendada</dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {formatRioDateTime(syncMeta.nextScheduledSyncAt)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-tertiary)]">Coletados / Novos</dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {syncMeta.totalScraped} / {syncMeta.newEventsCount}
                      </dd>
                    </div>
                  </dl>

                  {syncMeta.sources.length > 0 ? (
                    <div className="mt-2.5 max-h-64 space-y-3 overflow-y-auto pr-1 text-[12px]">
                      {(
                        ['bilheterias', 'leis-incentivo', 'empresas-portais', 'espacos-fixos'] as SyncSourceGroup[]
                      ).map((groupKey) => {
                        const groupSources = syncMeta.sources.filter(
                          (s) => (s.group ?? 'espacos-fixos') === groupKey,
                        );
                        if (groupSources.length === 0) return null;
                        return (
                          <div key={groupKey}>
                            <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                              {SYNC_GROUP_LABELS[groupKey]}
                            </p>
                            <ul className="space-y-1">
                              {groupSources.map((src) => (
                                <li
                                  key={src.sourceId}
                                  className="flex items-center justify-between gap-2"
                                >
                                  <span className="flex min-w-0 items-center gap-1.5 text-[var(--text-secondary)]">
                                    <span
                                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                                      style={{
                                        backgroundColor:
                                          src.brand === 'claro'
                                            ? 'var(--claro)'
                                            : src.brand === 'petrobras'
                                              ? 'var(--petrobras)'
                                              : 'var(--border-strong)',
                                      }}
                                    />
                                    <span className="truncate">{src.sourceName}</span>
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1 tabular-nums text-[11px]">
                                    {src.status === 'ok' && (
                                      <span className="inline-flex items-center gap-1 text-[var(--petrobras-text)]">
                                        <Check className="h-3 w-3" strokeWidth={2} />
                                        {typeof src.checkedCount === 'number' && src.checkedCount > 0
                                          ? `${src.checkedCount}→${src.foundCount}`
                                          : src.foundCount}
                                        {src.addedCount > 0 ? ` (+${src.addedCount})` : ''}
                                      </span>
                                    )}
                                    {src.status === 'empty' && (
                                      <span className="text-[var(--text-tertiary)]">
                                        {typeof src.checkedCount === 'number' && src.checkedCount > 0
                                          ? `${src.checkedCount}→0`
                                          : '0 itens'}
                                      </span>
                                    )}
                                    {src.status === 'error' && (
                                      <span
                                        className="inline-flex items-center gap-1 text-[var(--claro-text)]"
                                        title={src.errorMessage}
                                      >
                                        <AlertCircle className="h-3 w-3" strokeWidth={1.8} />
                                        falha
                                      </span>
                                    )}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-2.5 text-[12px] text-[var(--text-tertiary)]">
                      Nenhuma busca ao vivo executada ainda nesta sessão.
                    </p>
                  )}

                  {syncMeta.sources.length > 0 && (
                    <p className="mt-2 text-[11px] text-[var(--text-tertiary)] tabular-nums">
                      {okSources} fontes com dados · {errorSources} com falha
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => {
                      onSyncNow();
                    }}
                    className="mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-[var(--text-primary)] px-3 text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                      strokeWidth={1.8}
                    />
                    {isSyncing ? 'Buscando nos sites…' : 'Atualizar fontes agora'}
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenNewEvent}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--text-primary)] px-3 text-[12px] font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Evento</span>
            </button>
          </div>
        </div>

        {/* Navegação das abas */}
        <nav className="-mb-px flex items-center gap-6 overflow-x-auto" aria-label="Navegação principal">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const count =
              tab.id === 'agenda'
                ? totalEvents
                : tab.id === 'espacos'
                  ? venuesCount
                  : undefined;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 pb-3 text-[13px] font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-[var(--text-primary)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
                {typeof count === 'number' && (
                  <span className="text-[11px] font-normal text-[var(--text-tertiary)] tabular-nums">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
