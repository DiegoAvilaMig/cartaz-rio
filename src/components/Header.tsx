'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  History,
  Plus,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { formatRioDateTime } from '@/lib/format';
import {
  SYNC_GROUP_LABELS,
  type SyncMetadata,
  type SyncMode,
  type SyncSourceGroup,
} from '@/types/event';

export type ActiveTab = 'agenda' | 'espacos' | 'calendario';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  totalEvents: number;
  venuesCount: number;
  syncMeta: SyncMetadata;
  isSyncing: boolean;
  onSyncNow: (mode: SyncMode) => void;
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
  const [showHistory, setShowHistory] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setSyncOpen(false);
      }
    }
    function handleEsc(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setSyncOpen(false);
      }
    }
    if (syncOpen) {
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleEsc);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [syncOpen]);

  const okSources = syncMeta.sources.filter((s) => s.status === 'ok').length;
  const emptySources = syncMeta.sources.filter((s) => s.status === 'empty').length;
  const blockedSources = syncMeta.sources.filter((s) => s.status === 'blocked').length;
  const errorSources = syncMeta.sources.filter((s) => s.status === 'error').length;
  const issueSources = syncMeta.sources.filter(
    (s) => s.status === 'error' || s.status === 'blocked',
  );
  const totalChecked =
    syncMeta.totalChecked ??
    syncMeta.sources.reduce((acc, s) => acc + (s.checkedCount ?? 0), 0);
  const history = syncMeta.history ?? [];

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
            {/* Sync automático diário + auditoria de cobertura */}
            <div className="relative" ref={popoverRef}>
              <button
                type="button"
                onClick={() => setSyncOpen((prev) => !prev)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
                aria-expanded={syncOpen}
                title="Cobertura diária das fontes (07:00 BRT)"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-[var(--text-primary)]' : ''}`}
                  strokeWidth={1.6}
                />
                <span className="hidden md:inline tabular-nums">
                  {isSyncing ? 'Atualizando…' : 'Sync 07h'}
                </span>
                {!isSyncing && errorSources > 0 && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[var(--claro)]"
                    title={`${errorSources} fonte(s) com erro`}
                  />
                )}
                {!isSyncing && syncMeta.newEventsCount > 0 && (
                  <span className="rounded bg-[var(--petrobras-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--petrobras-text)] tabular-nums">
                    +{syncMeta.newEventsCount}
                  </span>
                )}
              </button>

              {syncOpen && (
                <div className="fixed inset-x-4 top-[60px] z-40 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4 shadow-xl overscroll-contain sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[380px] sm:max-w-[calc(100vw-2rem)]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                        Cobertura das fontes
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                        <Clock className="h-3 w-3 shrink-0" strokeWidth={1.6} />
                        <span>Diária 07:00 BRT · Profunda toda quarta 07:00 BRT</span>
                      </p>
                    </div>
                    {history.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowHistory((prev) => !prev)}
                        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                          showHistory
                            ? 'border-[var(--text-primary)] bg-[var(--surface)] text-[var(--text-primary)]'
                            : 'border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <History className="h-3 w-3 shrink-0" strokeWidth={1.7} />
                        Histórico ({history.length})
                      </button>
                    )}
                  </div>

                  {/* Métricas de cobertura */}
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-y border-[var(--border)] py-2.5 text-[12px] tabular-nums">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-tertiary)]">Última checagem</dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {formatRioDateTime(syncMeta.lastDailyCheckAt ?? syncMeta.lastSyncAt)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-tertiary)]">Próxima 07h</dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {formatRioDateTime(syncMeta.nextDailyCheckAt ?? syncMeta.nextScheduledSyncAt)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-tertiary)]">Última profunda</dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {formatRioDateTime(syncMeta.lastWeeklyDeepSyncAt ?? syncMeta.lastScheduledSyncAt)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-tertiary)]">Próx. quarta</dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {formatRioDateTime(syncMeta.nextWeeklyDeepSyncAt ?? null)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-tertiary)]">Checados</dt>
                      <dd className="font-medium text-[var(--text-primary)]">{totalChecked}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-tertiary)]">Coletados / Novos</dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {syncMeta.totalScraped} / +{syncMeta.newEventsCount}
                      </dd>
                    </div>
                    {(syncMeta.promotedCount ?? 0) > 0 && (
                      <div className="col-span-2 flex justify-between gap-2 pt-0.5 text-[var(--confirmed)]">
                        <dt>Promovidos a confirmado</dt>
                        <dd className="font-semibold">+{syncMeta.promotedCount}</dd>
                      </div>
                    )}
                    {(syncMeta.verifiedUpcomingCount ?? 0) > 0 && (
                      <div className="col-span-2 flex justify-between gap-2 pt-0.5 text-[var(--text-secondary)]">
                        <dt>Próximos links verificados</dt>
                        <dd className="font-medium">
                          {syncMeta.verifiedUpcomingCount}
                          {(syncMeta.flaggedEventsCount ?? 0) > 0
                            ? ` (${syncMeta.flaggedEventsCount} alerta(s))`
                            : ' (OK)'}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {/* Alerta transparente se alguma fonte falhou ou foi bloqueada */}
                  {issueSources.length > 0 && !showHistory && (
                    <div
                      className="mt-2.5 rounded-md border px-2.5 py-2 text-[11px] leading-[1.45]"
                      style={{
                        backgroundColor:
                          errorSources > 0 ? 'var(--claro-bg)' : 'var(--blocked-bg)',
                        borderColor:
                          errorSources > 0 ? '#fecaca' : 'var(--blocked-border)',
                        color:
                          errorSources > 0 ? 'var(--claro-text)' : 'var(--blocked)',
                      }}
                    >
                      <p className="font-semibold">
                        {errorSources > 0
                          ? `${errorSources} fonte(s) com erro`
                          : `${blockedSources} fonte(s) bloqueada(s) por WAF/Geo`}
                        {errorSources > 0 && blockedSources > 0
                          ? ` · ${blockedSources} bloqueada(s)`
                          : ''}
                      </p>
                      <ul className="mt-1 space-y-0.5 opacity-90">
                        {issueSources.slice(0, 3).map((src) => (
                          <li key={src.sourceId} className="truncate">
                            • {src.sourceName}: {src.errorMessage ?? src.status}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {showHistory ? (
                    <div className="mt-2.5 max-h-64 space-y-2 overflow-y-auto pr-1 text-[11px] tabular-nums">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                        Últimas execuções persistidas (/data)
                      </p>
                      {history.slice(0, 8).map((run, idx) => (
                        <div
                          key={`${run.runAt}-${idx}`}
                          className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[var(--text-primary)]">
                              {formatRioDateTime(run.runAt)}
                            </span>
                            <span className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px] uppercase tracking-[0.05em] text-[var(--text-secondary)] whitespace-nowrap">
                              {run.mode === 'daily-light'
                                ? 'Diária (rápida)'
                                : run.mode === 'weekly-deep'
                                  ? 'Semanal (profunda)'
                                  : run.scheduled
                                    ? 'Cron 07h'
                                    : 'Manual'}
                            </span>
                          </div>
                          <p className="mt-1 text-[var(--text-secondary)]">
                            {run.okSources}/{run.totalSources} com dados · {run.totalChecked} checados ·{' '}
                            +{run.newEventsCount} novos
                            {run.promotedCount > 0 ? ` · +${run.promotedCount} promovidos` : ''}
                            {(run.verifiedUpcomingCount ?? 0) > 0
                              ? ` · ${run.verifiedUpcomingCount} verificados`
                              : ''}
                          </p>
                          {(run.blockedSources > 0 || run.errorSources > 0) && (
                            <p className="mt-0.5 text-[10px] text-[var(--blocked)]">
                              {run.blockedSources > 0 ? `${run.blockedSources} bloqueadas` : ''}
                              {run.blockedSources > 0 && run.errorSources > 0 ? ' · ' : ''}
                              {run.errorSources > 0 ? `${run.errorSources} erros` : ''}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : syncMeta.sources.length > 0 ? (
                    <div className="mt-2.5 max-h-64 space-y-3 overflow-y-auto pr-1 text-[12px]">
                      {(
                        [
                          'bilheterias',
                          'leis-incentivo',
                          'empresas-portais',
                          'espacos-fixos',
                        ] as SyncSourceGroup[]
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
                                  title={
                                    src.errorMessage ??
                                    src.subSourceNotes?.join(' | ') ??
                                    `${src.method ?? ''} · ${src.durationMs}ms`
                                  }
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
                                      <span className="inline-flex items-center gap-1 text-[var(--confirmed)]">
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
                                    {src.status === 'blocked' && (
                                      <span
                                        className="inline-flex items-center gap-1 text-[var(--blocked)]"
                                        title={src.errorMessage}
                                      >
                                        <ShieldAlert className="h-3 w-3" strokeWidth={1.8} />
                                        WAF{src.httpStatus ? ` ${src.httpStatus}` : ''}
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

                  {syncMeta.sources.length > 0 && !showHistory && (
                    <p className="mt-2.5 text-[11px] text-[var(--text-tertiary)] tabular-nums">
                      {okSources} com dados · {emptySources} vazias · {blockedSources} WAF ·{' '}
                      {errorSources} falhas
                    </p>
                  )}

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => onSyncNow('daily-light')}
                      className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface)] disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`}
                        strokeWidth={1.8}
                      />
                      Checagem rápida
                    </button>
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => onSyncNow('weekly-deep')}
                      className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-[var(--text-primary)] px-2.5 text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`}
                        strokeWidth={1.8}
                      />
                      {isSyncing ? 'Buscando…' : 'Busca profunda'}
                    </button>
                  </div>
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
