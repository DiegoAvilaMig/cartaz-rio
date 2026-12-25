import { describe, expect, it } from 'vitest';
import { SEED_EVENTS } from '@/data/seed-events';
import { DEFAULT_FILTERS, filterAndSortEvents, groupEventsByPeriod } from './search';

describe('filterAndSortEvents', () => {
  const refDate = new Date('2026-12-25T15:00:00Z');

  it('matches without accents and case-insensitively', () => {
    const results = filterAndSortEvents(
      SEED_EVENTS,
      { ...DEFAULT_FILTERS, query: 'cecilia' },
      new Set(),
      refDate,
    );
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((e) => e.venueId === 'sala-cecilia-meireles')).toBe(true);
  });

  it('combines brand and sponsorshipType filters', () => {
    const results = filterAndSortEvents(
      SEED_EVENTS,
      { ...DEFAULT_FILTERS, brand: 'claro', sponsorshipType: 'pontual' },
      new Set(),
      refDate,
    );
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((e) => e.brand === 'claro' && e.sponsorshipType === 'pontual')).toBe(true);
  });

  it('filters favorites only', () => {
    const targetId = SEED_EVENTS[0].id;
    const results = filterAndSortEvents(
      SEED_EVENTS,
      { ...DEFAULT_FILTERS, onlyFavorites: true },
      new Set([targetId]),
      refDate,
    );
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe(targetId);
  });

  it('filters events occurring this week', () => {
    const results = filterAndSortEvents(
      SEED_EVENTS,
      { ...DEFAULT_FILTERS, period: 'this-week' },
      new Set(),
      refDate,
    );
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((e) => e.startDate <= '2027-01-01')).toBe(true);
  });

  it('groups events into chronological period sections', () => {
    const groups = groupEventsByPeriod(SEED_EVENTS, refDate);
    expect(groups.length).toBeGreaterThan(1);
    expect(groups[0].label).toBe('Esta semana');
  });

  it('filters strictly by certainty mode (only-confirmed vs all vs include-assumptions)', () => {
    const onlyConfirmed = filterAndSortEvents(
      SEED_EVENTS,
      { ...DEFAULT_FILTERS, certainty: 'only-confirmed' },
      new Set(),
      refDate,
    );
    const factual = filterAndSortEvents(
      SEED_EVENTS,
      { ...DEFAULT_FILTERS, certainty: 'all' },
      new Set(),
      refDate,
    );
    const withAssumptions = filterAndSortEvents(
      SEED_EVENTS,
      { ...DEFAULT_FILTERS, certainty: 'include-assumptions' },
      new Set(),
      refDate,
    );

    expect(onlyConfirmed.every((e) => e.certeza === 'confirmado')).toBe(true);
    expect(factual.every((e) => e.certeza !== 'suposicao')).toBe(true);
    expect(withAssumptions.some((e) => e.certeza === 'suposicao')).toBe(true);
    expect(withAssumptions.length).toBeGreaterThan(factual.length);
    expect(factual.length).toBeGreaterThan(onlyConfirmed.length);
  });
});
