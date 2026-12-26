'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { normalizeEventCertainty } from '@/lib/certainty';
import {
  DEFAULT_FILTERS,
  countActiveFilters,
  filterAndSortEvents,
  type SearchFilters,
} from '@/lib/search';
import type { CatalogSnapshot, CulturalEvent, SyncMode } from '@/types/event';
import { AgendaList } from './AgendaList';
import { CalendarView } from './CalendarView';
import { EventDetailDrawer } from './EventDetailDrawer';
import { Header, type ActiveTab } from './Header';
import { ManualEventModal } from './ManualEventModal';
import { SearchAndFilters } from './SearchAndFilters';
import { VenuesDirectory } from './VenuesDirectory';

const FAVORITES_KEY = 'cartaz-rio:favorites:v1';
const LOCAL_MANUAL_KEY = 'cartaz-rio:manual-events:v1';

interface CartazAppProps {
  initialSnapshot: CatalogSnapshot;
}

export function CartazApp({ initialSnapshot }: CartazAppProps) {
  const [events, setEvents] = useState<CulturalEvent[]>(initialSnapshot.events);
  const [syncMeta, setSyncMeta] = useState(initialSnapshot.syncMeta);
  const [activeTab, setActiveTab] = useState<ActiveTab>('agenda');
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [selectedEvent, setSelectedEvent] = useState<CulturalEvent | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CulturalEvent | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3800);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  // Hidrata filtros da URL + favoritos e eventos manuais locais
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextFilters: Partial<SearchFilters> = {};
    const q = params.get('q');
    const brand = params.get('marca');
    const tipo = params.get('tipo');
    const certeza = params.get('certeza');
    const cat = params.get('cat');
    const periodo = params.get('periodo');
    const regiao = params.get('regiao');
    const espaco = params.get('espaco');
    const salvos = params.get('salvos');
    const tab = params.get('aba');

    if (q) nextFilters.query = q;
    if (brand === 'claro' || brand === 'petrobras') nextFilters.brand = brand;
    if (tipo === 'fixo' || tipo === 'pontual') nextFilters.sponsorshipType = tipo;
    if (
      certeza === 'all' ||
      certeza === 'only-confirmed' ||
      certeza === 'include-assumptions'
    ) {
      nextFilters.certainty = certeza;
    }
    if (
      cat === 'show' ||
      cat === 'teatro' ||
      cat === 'festival' ||
      cat === 'musica-classica' ||
      cat === 'exposicao-cinema' ||
      cat === 'esporte-tech'
    ) {
      nextFilters.category = cat;
    }
    if (periodo === 'this-week' || periodo === 'this-month' || periodo === 'next-90-days') {
      nextFilters.period = periodo;
    }
    if (regiao === 'centro-lapa' || regiao === 'zona-sul' || regiao === 'barra-oeste') {
      nextFilters.region = regiao;
    }
    if (espaco) nextFilters.venueId = espaco;
    if (salvos === '1') nextFilters.onlyFavorites = true;
    if (tab === 'espacos' || tab === 'calendario') setActiveTab(tab);

    if (Object.keys(nextFilters).length > 0) {
      setFilters((prev) => ({ ...prev, ...nextFilters }));
    }

    try {
      const savedFavs = window.localStorage.getItem(FAVORITES_KEY);
      if (savedFavs) {
        const parsed = JSON.parse(savedFavs);
        if (Array.isArray(parsed)) {
          setFavorites(new Set(parsed.filter((id) => typeof id === 'string')));
        }
      }
    } catch {
      // ignora erro de leitura
    }

    try {
      const savedManual = window.localStorage.getItem(LOCAL_MANUAL_KEY);
      if (savedManual) {
        const localEvents = JSON.parse(savedManual) as CulturalEvent[];
        if (Array.isArray(localEvents) && localEvents.length > 0) {
          setEvents((prev) => {
            const existingIds = new Set(prev.map((e) => e.id));
            const extras = localEvents.filter((e) => !existingIds.has(e.id));
            return extras.length > 0 ? [...prev, ...extras] : prev;
          });
        }
      }
    } catch {
      // ignora erro de leitura
    }
  }, []);

  // Checagem silenciosa de frescor diário (07:00 BRT) após montar
  useEffect(() => {
    let cancelled = false;
    fetch('/api/events')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || cancelled) return;
        setSyncMeta(data.syncMeta);
        setEvents((prev) => {
          const localOnly = prev.filter((e) => e.source === 'manual');
          const serverIds = new Set((data.events as CulturalEvent[]).map((e) => e.id));
          const missingLocal = localOnly.filter((e) => !serverIds.has(e.id));
          return [...(data.events as CulturalEvent[]), ...missingLocal];
        });
      })
      .catch(() => {
        // mantém snapshot inicial do SSR
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sincroniza filtros na URL sem poluir o histórico
  useEffect(() => {
    const params = new URLSearchParams();
    if (activeTab !== 'agenda') params.set('aba', activeTab);
    if (filters.query.trim()) params.set('q', filters.query.trim());
    if (filters.brand !== 'all') params.set('marca', filters.brand);
    if (filters.sponsorshipType !== 'all') params.set('tipo', filters.sponsorshipType);
    if (filters.certainty !== DEFAULT_FILTERS.certainty) params.set('certeza', filters.certainty);
    if (filters.category !== 'all') params.set('cat', filters.category);
    if (filters.period !== 'all') params.set('periodo', filters.period);
    if (filters.region !== 'all') params.set('regiao', filters.region);
    if (filters.venueId) params.set('espaco', filters.venueId);
    if (filters.onlyFavorites) params.set('salvos', '1');

    const queryString = params.toString();
    const target = queryString ? `${window.location.pathname}?${queryString}` : window.location.pathname;
    window.history.replaceState(null, '', target);
  }, [filters, activeTab]);

  const persistLocalManual = useCallback((manualList: CulturalEvent[]) => {
    try {
      window.localStorage.setItem(LOCAL_MANUAL_KEY, JSON.stringify(manualList));
    } catch {
      // ignora quota
    }
  }, []);

  const handleToggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // ignora quota
      }
      return next;
    });
  }, []);

  const handleSyncNow = useCallback(
    async (mode: SyncMode = 'weekly-deep') => {
      setIsSyncing(true);
      try {
        const res = await fetch(`/api/sync?mode=${mode}`, { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao atualizar fontes');

        setSyncMeta(data.syncMeta);
        setEvents((prev) => {
          const localOnly = prev.filter((e) => e.source === 'manual');
          const serverIds = new Set((data.events as CulturalEvent[]).map((e) => e.id));
          const missingLocal = localOnly.filter((e) => !serverIds.has(e.id));
          return [...(data.events as CulturalEvent[]), ...missingLocal];
        });

        const news = data.syncMeta.newEventsCount as number;
        const promoted = (data.syncMeta.promotedCount as number | undefined) ?? 0;
        const verified = (data.syncMeta.verifiedUpcomingCount as number | undefined) ?? 0;
        const parts = [mode === 'daily-light' ? 'Checagem diária concluída' : 'Busca aprofundada concluída'];
        if (news > 0) parts.push(`${news} ${news === 1 ? 'novo' : 'novos'}`);
        if (promoted > 0) parts.push(`${promoted} promovido(s) a confirmado`);
        if (mode === 'daily-light' && verified > 0) parts.push(`${verified} verificados`);
        if (news === 0 && promoted === 0 && (mode !== 'daily-light' || verified === 0)) {
          parts.push('nenhuma novidade no momento');
        }
        showToast(parts.join(' · '));
      } catch {
        showToast('Não foi possível concluir a atualização agora.');
      } finally {
        setIsSyncing(false);
      }
    },
    [showToast],
  );

  const handleSaveManualEvent = useCallback(
    async (payload: Record<string, unknown>, existingId?: string): Promise<string | null> => {
      try {
        const endpoint = existingId ? `/api/custom-events/${existingId}` : '/api/custom-events';
        const method = existingId ? 'PUT' : 'POST';
        const res = await fetch(endpoint, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          return data.error || 'Verifique os campos obrigatórios.';
        }

        const saved = data.event as CulturalEvent;
        setEvents((prev) => {
          const next = existingId
            ? prev.map((e) => (e.id === existingId ? saved : e))
            : [...prev, saved];
          persistLocalManual(next.filter((e) => e.source === 'manual'));
          return next;
        });

        setSelectedEvent(saved);
        showToast(existingId ? 'Evento atualizado.' : 'Evento adicionado à agenda.');
        return null;
      } catch {
        return 'Erro de conexão ao salvar o evento.';
      }
    },
    [persistLocalManual, showToast],
  );

  const handleDeleteManualEvent = useCallback(
    async (event: CulturalEvent) => {
      try {
        await fetch(`/api/custom-events/${event.id}`, { method: 'DELETE' });
        setEvents((prev) => {
          const next = prev.filter((e) => e.id !== event.id);
          persistLocalManual(next.filter((e) => e.source === 'manual'));
          return next;
        });
        setSelectedEvent(null);
        showToast('Evento removido.');
      } catch {
        showToast('Erro ao remover o evento.');
      }
    },
    [persistLocalManual, showToast],
  );

  const updateFilters = useCallback((patch: Partial<SearchFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
  }, []);

  const certaintyCounts = useMemo(() => {
    const counts = { confirmado: 0, provavel: 0, suposicao: 0 };
    for (const ev of events) {
      const c = normalizeEventCertainty(ev);
      counts[c] += 1;
    }
    return counts;
  }, [events]);

  const filteredEvents = useMemo(
    () => filterAndSortEvents(events, filters, favorites),
    [events, filters, favorites],
  );

  const venuesById = useMemo(
    () => new Map(initialSnapshot.venues.map((v) => [v.id, v])),
    [initialSnapshot.venues],
  );

  const selectedVenue = filters.venueId ? venuesById.get(filters.venueId) : undefined;
  const activeCount = countActiveFilters(filters);

  return (
    <div className="min-h-screen overflow-x-clip bg-[var(--bg)]">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        totalEvents={events.length}
        venuesCount={initialSnapshot.venues.length}
        syncMeta={syncMeta}
        isSyncing={isSyncing}
        onSyncNow={handleSyncNow}
        onOpenNewEvent={() => {
          setEditingEvent(null);
          setModalOpen(true);
        }}
      />

      {activeTab !== 'espacos' && (
        <SearchAndFilters
          filters={filters}
          onChange={updateFilters}
          onReset={resetFilters}
          favoritesCount={favorites.size}
          selectedVenue={selectedVenue}
          resultCount={filteredEvents.length}
          certaintyCounts={certaintyCounts}
        />
      )}

      <main>
        {activeTab === 'agenda' && (
          <AgendaList
            events={filteredEvents}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            onSelectEvent={setSelectedEvent}
            onResetFilters={resetFilters}
            hasActiveFilters={activeCount > 0}
          />
        )}

        {activeTab === 'espacos' && (
          <VenuesDirectory
            venues={initialSnapshot.venues}
            events={events}
            onFilterByVenue={(venueId) => {
              setFilters({ ...DEFAULT_FILTERS, venueId });
              setActiveTab('agenda');
            }}
          />
        )}

        {activeTab === 'calendario' && (
          <CalendarView
            events={filteredEvents}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            onSelectEvent={setSelectedEvent}
          />
        )}
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--bg)]">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-6 text-[12px] text-[var(--text-tertiary)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            Cartaz Rio · Curadoria independente de patrocínios Claro e Petrobras no Rio de Janeiro.
          </p>
          <p>Checagem diária às 07:00 BRT · Busca aprofundada toda quarta às 07:00 BRT.</p>
        </div>
      </footer>

      <EventDetailDrawer
        event={selectedEvent}
        venue={selectedEvent?.venueId ? venuesById.get(selectedEvent.venueId) : undefined}
        isFavorite={selectedEvent ? favorites.has(selectedEvent.id) : false}
        onClose={() => setSelectedEvent(null)}
        onToggleFavorite={handleToggleFavorite}
        onEditManual={(ev) => {
          setSelectedEvent(null);
          setEditingEvent(ev);
          setModalOpen(true);
        }}
        onDeleteManual={handleDeleteManualEvent}
      />

      <ManualEventModal
        open={modalOpen}
        editingEvent={editingEvent}
        venues={initialSnapshot.venues}
        onClose={() => {
          setModalOpen(false);
          setEditingEvent(null);
        }}
        onSave={handleSaveManualEvent}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[var(--text-primary)] px-4 py-2 text-[12px] font-medium text-white shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
