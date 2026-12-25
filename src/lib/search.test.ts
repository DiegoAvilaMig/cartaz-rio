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
});
