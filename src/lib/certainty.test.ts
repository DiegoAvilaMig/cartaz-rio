import { describe, expect, it } from 'vitest';
import {
  classifyCertainty,
  isPromotion,
  mergeDiscoverySources,
  normalizeEventCertainty,
} from './certainty';

describe('classifyCertainty', () => {
  it('requires official date, verifiable current sponsorship AND verifiedAt for confirmado', () => {
    expect(
      classifyCertainty({
        hasOfficialDate: true,
        hasVerifiableCurrentSponsorship: true,
        verifiedAt: '2026-12-25T22:00:00.000Z',
      }),
    ).toBe('confirmado');

    // Missing verifiedAt -> cannot be confirmado
    expect(
      classifyCertainty({
        hasOfficialDate: true,
        hasVerifiableCurrentSponsorship: true,
      }),
    ).toBe('provavel');

    // Strong lead only -> provavel
    expect(
      classifyCertainty({
        hasOfficialDate: true,
        hasVerifiableCurrentSponsorship: false,
        hasStrongSponsorshipLead: true,
        verifiedAt: '2026-12-25T22:00:00.000Z',
      }),
    ).toBe('provavel');

    // Historical estimate -> always suposicao
    expect(
      classifyCertainty({
        hasOfficialDate: false,
        hasVerifiableCurrentSponsorship: false,
        isHistoricalEstimate: true,
      }),
    ).toBe('suposicao');
  });

  it('tracks promotions strictly upward', () => {
    expect(isPromotion('suposicao', 'confirmado')).toBe(true);
    expect(isPromotion('provavel', 'confirmado')).toBe(true);
    expect(isPromotion('suposicao', 'provavel')).toBe(true);
    expect(isPromotion('confirmado', 'confirmado')).toBe(false);
    expect(isPromotion('confirmado', 'provavel')).toBe(false);
  });

  it('normalizes legacy events honestly without faking confirmado', () => {
    expect(
      normalizeEventCertainty({
        id: 'legacy-1',
        title: 'Evento Anual',
        status: 'temporada-anual',
        source: 'seed',
        url: 'https://example.com',
        certeza: 'confirmado',
        verifiedAt: '2026-12-25T22:00:00.000Z',
        sponsorshipProofUrl: 'https://example.com',
      }),
    ).toBe('suposicao');

    expect(
      normalizeEventCertainty({
        id: 'legacy-2',
        title: 'Evento sem prova',
        status: 'confirmado',
        source: 'scraper',
        url: 'https://example.com',
        certeza: 'confirmado',
      }),
    ).toBe('provavel');
  });

  it('merges and deduplicates discovery sources preserving order', () => {
    expect(
      mergeDiscoverySources(
        ['Sopa Cultural', 'SALIC'],
        'Sopa Cultural',
        ['ABIH-RJ', 'salic'],
        'Site oficial',
      ),
    ).toEqual(['Sopa Cultural', 'SALIC', 'ABIH-RJ', 'Site oficial']);
  });
});
