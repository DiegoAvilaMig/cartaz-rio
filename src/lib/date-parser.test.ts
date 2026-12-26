import { describe, expect, it } from 'vitest';
import {
  getLastWednesdayCutoff7amBRT,
  getNextScheduled7amBRT,
  getNextWednesday7amBRT,
  getRioTodayISO,
  getTodayCutoff7amBRT,
  isRioWednesday,
  parseBrazilianDateRange,
} from './date-parser';

describe('parseBrazilianDateRange', () => {
  const refDec2026 = new Date('2026-12-25T15:00:00Z'); // 12:00 BRT

  it('parses ISO dates and ranges', () => {
    expect(parseBrazilianDateRange('2027-01-15', refDec2026)).toEqual({
      startDate: '2027-01-15',
    });
    expect(parseBrazilianDateRange('2027-02-13 a 2027-02-21', refDec2026)).toEqual({
      startDate: '2027-02-13',
      endDate: '2027-02-21',
    });
  });

  it('parses Brazilian same-month textual range', () => {
    expect(parseBrazilianDateRange('08 a 31 de janeiro de 2027', refDec2026)).toEqual({
      startDate: '2027-01-08',
      endDate: '2027-01-31',
    });
  });

  it('parses cross-month range across year boundary', () => {
    expect(parseBrazilianDateRange('26 de dezembro a 03 de janeiro', refDec2026)).toEqual({
      startDate: '2026-12-26',
      endDate: '2027-01-03',
    });
  });

  it('infers next year for slash dates in early next year when in December', () => {
    expect(parseBrazilianDateRange('Show especial 09/01', refDec2026)).toEqual({
      startDate: '2027-01-09',
    });
  });

  it('parses short year format', () => {
    expect(parseBrazilianDateRange('Feijoada do Rival 8/3/26', refDec2026)).toEqual({
      startDate: '2026-03-08',
    });
  });

  it('parses same-month slash ranges like "9 a 31/1" and "12 a 16/01/2027"', () => {
    expect(parseBrazilianDateRange('Programação de 9 a 31/1 na Ilha', refDec2026)).toEqual({
      startDate: '2027-01-09',
      endDate: '2027-01-31',
    });
    expect(parseBrazilianDateRange('CasaBloco 12 a 16/01/2027 no Jockey Club', refDec2026)).toEqual({
      startDate: '2027-01-12',
      endDate: '2027-01-16',
    });
  });

  it('preserves start date before "até <text date>" instead of returning only the end date', () => {
    expect(
      parseBrazilianDateRange(
        'Centro cultural no Flamengo abre programação gratuita de férias em 9/1, com festival de música, peça infantil e duas exposições até 28 de fevereiro.',
        refDec2026,
      ),
    ).toEqual({
      startDate: '2027-01-09',
      endDate: '2027-02-28',
    });
  });

  it('anchors month-only dates to the provided publish reference date without projecting old posts into next year', () => {
    const augRef = new Date('2026-08-06T12:00:00Z');
    expect(parseBrazilianDateRange('Lança novo programa artístico no dia 28 de agosto', augRef)).toEqual({
      startDate: '2026-08-28',
    });
  });

  it('returns null when no date is present', () => {
    expect(parseBrazilianDateRange('Programação especial sem data definida', refDec2026)).toBeNull();
  });
});

describe('America/Sao_Paulo 07:00 BRT scheduling helpers', () => {
  it('computes today ISO in Rio timezone', () => {
    // 2026-12-26 01:00 UTC is still 2026-12-25 22:00 BRT
    expect(getRioTodayISO(new Date('2026-12-26T01:00:00Z'))).toBe('2026-12-25');
  });

  it('returns today 07:00 BRT cutoff when past 07:00 BRT', () => {
    const now = new Date('2026-12-25T15:00:00Z'); // 12:00 BRT
    expect(getTodayCutoff7amBRT(now).toISOString()).toBe('2026-12-25T10:00:00.000Z');
    expect(getNextScheduled7amBRT(now).toISOString()).toBe('2026-12-26T10:00:00.000Z');
  });

  it('returns yesterday 07:00 BRT cutoff when before 07:00 BRT', () => {
    const now = new Date('2026-12-25T09:00:00Z'); // 06:00 BRT
    expect(getTodayCutoff7amBRT(now).toISOString()).toBe('2026-12-24T10:00:00.000Z');
    expect(getNextScheduled7amBRT(now).toISOString()).toBe('2026-12-25T10:00:00.000Z');
  });

  it('computes Wednesday weekly deep sync schedule in America/Sao_Paulo', () => {
    // 2026-12-26 is Saturday 01:36 BRT (04:36 UTC)
    const sat = new Date('2026-12-26T04:36:00Z');
    expect(isRioWednesday(sat)).toBe(false);
    expect(getNextWednesday7amBRT(sat).toISOString()).toBe('2026-12-30T10:00:00.000Z');
    expect(getLastWednesdayCutoff7amBRT(sat).toISOString()).toBe('2026-12-23T10:00:00.000Z');

    // Wednesday 2026-12-30 06:00 BRT (before 07:00)
    const wedEarly = new Date('2026-12-30T09:00:00Z');
    expect(isRioWednesday(wedEarly)).toBe(true);
    expect(getNextWednesday7amBRT(wedEarly).toISOString()).toBe('2026-12-30T10:00:00.000Z');
    expect(getLastWednesdayCutoff7amBRT(wedEarly).toISOString()).toBe('2026-12-23T10:00:00.000Z');

    // Wednesday 2026-12-30 08:00 BRT (after 07:00)
    const wedLate = new Date('2026-12-30T11:00:00Z');
    expect(isRioWednesday(wedLate)).toBe(true);
    expect(getNextWednesday7amBRT(wedLate).toISOString()).toBe('2027-01-06T10:00:00.000Z');
    expect(getLastWednesdayCutoff7amBRT(wedLate).toISOString()).toBe('2026-12-30T10:00:00.000Z');
  });
});
