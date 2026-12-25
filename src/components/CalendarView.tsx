'use client';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatEventDateFull } from '@/lib/format';
import { getRioTodayISO } from '@/lib/date-parser';
import type { CulturalEvent } from '@/types/event';
import { EventRow } from './EventRow';

interface CalendarViewProps {
  events: CulturalEvent[];
  favorites: Set<string>;
  onToggleFavorite: (id: string) => void;
  onSelectEvent: (event: CulturalEvent) => void;
}

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function CalendarView({
  events,
  favorites,
  onToggleFavorite,
  onSelectEvent,
}: CalendarViewProps) {
  const todayISO = getRioTodayISO();
  const [initYear, initMonth] = todayISO.split('-').map(Number);

  const [viewYear, setViewYear] = useState(initYear);
  const [viewMonth, setViewMonth] = useState(initMonth); // 1-12
  const [selectedDay, setSelectedDay] = useState<string>(todayISO);

  const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay();

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CulturalEvent[]>();
    const monthStart = `${viewYear}-${pad2(viewMonth)}-01`;
    const monthEnd = `${viewYear}-${pad2(viewMonth)}-${pad2(daysInMonth)}`;

    for (const ev of events) {
      const evEnd = ev.endDate ?? ev.startDate;
      if (ev.startDate > monthEnd || evEnd < monthStart) continue;

      const startDay = ev.startDate < monthStart ? 1 : Number(ev.startDate.slice(8, 10));
      const endDay = evEnd > monthEnd ? daysInMonth : Number(evEnd.slice(8, 10));

      for (let d = startDay; d <= endDay; d += 1) {
        const key = `${viewYear}-${pad2(viewMonth)}-${pad2(d)}`;
        const list = map.get(key);
        if (list) list.push(ev);
        else map.set(key, [ev]);
      }
    }
    return map;
  }, [events, viewYear, viewMonth, daysInMonth]);

  function shiftMonth(delta: number) {
    const next = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1));
    const ny = next.getUTCFullYear();
    const nm = next.getUTCMonth() + 1;
    setViewYear(ny);
    setViewMonth(nm);
    setSelectedDay(`${ny}-${pad2(nm)}-01`);
  }

  const cells: Array<{ iso: string | null; day: number | null }> = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({ iso: null, day: null });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push({ iso: `${viewYear}-${pad2(viewMonth)}-${pad2(d)}`, day: d });
  }

  const selectedEvents = eventsByDay.get(selectedDay) ?? [];

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
        <div className="flex items-center gap-3">
          <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
            {MONTH_NAMES[viewMonth - 1]} {viewYear}
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
              aria-label="Mês anterior"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.7} />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
              aria-label="Próximo mês"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.7} />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--claro)]" />
            Claro
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--petrobras)]" />
            Petrobras
          </span>
        </div>
      </div>

      {/* Cabeçalho dias da semana */}
      <div className="grid grid-cols-7 border-t border-l border-[var(--border)] bg-[var(--surface)]">
        {WEEKDAYS.map((wd) => (
          <div
            key={wd}
            className="border-r border-b border-[var(--border)] py-2 text-center text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-tertiary)]"
          >
            {wd}
          </div>
        ))}
      </div>

      {/* Grade do mês */}
      <div className="grid grid-cols-7 border-l border-[var(--border)]">
        {cells.map((cell, idx) => {
          if (!cell.iso || cell.day === null) {
            return (
              <div
                key={`empty-${idx}`}
                className="min-h-[68px] border-r border-b border-[var(--border)] bg-[var(--surface-hover)] sm:min-h-[82px]"
              />
            );
          }

          const dayEvents = eventsByDay.get(cell.iso) ?? [];
          const hasClaro = dayEvents.some((e) => e.brand === 'claro');
          const hasPetrobras = dayEvents.some((e) => e.brand === 'petrobras');
          const isSelected = cell.iso === selectedDay;
          const isToday = cell.iso === todayISO;

          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => setSelectedDay(cell.iso!)}
              className={`flex min-h-[68px] flex-col items-start justify-between border-r border-b border-[var(--border)] p-2 text-left transition-colors sm:min-h-[82px] ${
                isSelected
                  ? 'bg-[var(--text-primary)] text-white'
                  : 'bg-[var(--bg)] text-[var(--text-primary)] hover:bg-[var(--surface)]'
              }`}
            >
              <span
                className={`text-[12px] font-medium tabular-nums ${
                  isToday && !isSelected
                    ? 'underline underline-offset-4 font-semibold'
                    : ''
                }`}
              >
                {cell.day}
              </span>

              {dayEvents.length > 0 && (
                <div className="flex w-full items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    {hasClaro && (
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: isSelected ? '#fca5a5' : 'var(--claro)',
                        }}
                      />
                    )}
                    {hasPetrobras && (
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: isSelected ? '#6ee7b7' : 'var(--petrobras)',
                        }}
                      />
                    )}
                  </div>
                  <span
                    className={`hidden text-[10px] tabular-nums sm:inline ${
                      isSelected ? 'text-white/80' : 'text-[var(--text-tertiary)]'
                    }`}
                  >
                    {dayEvents.length}
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Lista do dia selecionado */}
      <div className="mt-8">
        <div className="flex items-baseline justify-between border-b border-[var(--border-strong)] pb-2">
          <h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
            {formatEventDateFull(selectedDay)}
          </h3>
          <span className="text-[12px] text-[var(--text-tertiary)] tabular-nums">
            {selectedEvents.length} {selectedEvents.length === 1 ? 'evento' : 'eventos'}
          </span>
        </div>

        {selectedEvents.length === 0 ? (
          <p className="py-8 text-[13px] text-[var(--text-tertiary)]">
            Nenhum evento listado para esta data.
          </p>
        ) : (
          <div>
            {selectedEvents.map((ev) => (
              <EventRow
                key={ev.id}
                event={ev}
                isFavorite={favorites.has(ev.id)}
                onToggleFavorite={onToggleFavorite}
                onSelect={onSelectEvent}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
