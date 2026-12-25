import { describe, expect, it } from 'vitest';
import {
  detectBrandSponsorshipInText,
  extractProjectCoreName,
  extractSignificantTokens,
  isRioDeJaneiroEvent,
  matchFixedVenue,
  matchRouanetProject,
  matchSpcProject,
} from './sponsorship-verifier';

describe('detectBrandSponsorshipInText', () => {
  it('avoids false positives for common Portuguese word "claro"', () => {
    expect(detectBrandSponsorshipInText('Fica claro que o show será incrível na Lapa')).toBeNull();
    expect(detectBrandSponsorshipInText('Noite em claro no Centro do Rio')).toBeNull();
    expect(detectBrandSponsorshipInText('Um céu claro sobre a Marina da Glória')).toBeNull();
    expect(
      detectBrandSponsorshipInText(
        'O bar no Jockey apresenta alta gastronomia, coquetelaria e, claro, boa música ao vivo',
      ),
    ).toBeNull();
  });

  it('matches genuine Claro sponsorship contexts', () => {
    expect(detectBrandSponsorshipInText('Pré-venda exclusiva para clientes Claro Clube')?.brand).toBe(
      'claro',
    );
    expect(detectBrandSponsorshipInText('Patrocínio máster: Claro')?.brand).toBe('claro');
    expect(detectBrandSponsorshipInText('Apresentado pela Claro no Jockey Club')?.brand).toBe(
      'claro',
    );
    expect(detectBrandSponsorshipInText('Temporada no Teatro Claro MAIS RJ')?.brand).toBe('claro');
  });

  it('rejects incidental/biographical Petrobras mentions that do not sponsor the event', () => {
    expect(
      detectBrandSponsorshipInText(
        'Teatro da Ilha recebe Rafael Portugal em janeiro, sob direção do produtor Rômulo Sales, fundador do Teatro Nova Iguaçu Petrobras.',
      ),
    ).toBeNull();
    expect(
      detectBrandSponsorshipInText(
        'Show independente perto da sede da Petrobras no Centro do Rio',
      ),
    ).toBeNull();
  });

  it('matches genuine Petrobras sponsorship contexts', () => {
    expect(detectBrandSponsorshipInText('Selecionado no edital Petrobras Cultural')?.brand).toBe(
      'petrobras',
    );
    expect(detectBrandSponsorshipInText('Show no Teatro Rival Petrobras')?.brand).toBe('petrobras');
    expect(detectBrandSponsorshipInText('Patrocínio Petrobras na Marina da Glória')?.brand).toBe(
      'petrobras',
    );
    expect(
      detectBrandSponsorshipInText('MINISTÉRIO DA CULTURA E PETROBRAS APRESENTAM CasaBloco')?.brand,
    ).toBe('petrobras');
  });
});

describe('matchFixedVenue & matchRouanetProject', () => {
  it('matches known fixed venue aliases', () => {
    expect(matchFixedVenue('Exposição no antigo Oi Futuro no Flamengo')?.id).toBe(
      'petrobras-futuros',
    );
    expect(matchFixedVenue('Peça em cartaz no Teatro Poeirinha')?.id).toBe('teatro-poeira');
  });

  it('cross-matches ticketing titles against SALIC Rouanet index', () => {
    const index = [
      {
        pronac: '2612345',
        nome: 'Circuito Carioca de Musica Instrumental Contemporanea',
        coreName: extractProjectCoreName('Circuito Carioca de Musica Instrumental Contemporanea'),
        normalizedTokens: extractSignificantTokens(
          'Circuito Carioca de Musica Instrumental Contemporanea',
        ),
        brand: 'petrobras' as const,
        valorCaptado: 500000,
        municipio: 'Rio de Janeiro',
        dataTermino: '2027-12-31',
      },
    ];
    const hit = matchRouanetProject('Circuito Carioca de Música Instrumental no Centro', index, '2027-02-01');
    expect(hit?.project.pronac).toBe('2612345');
    expect(hit?.project.brand).toBe('petrobras');
    expect(hit?.isCurrentEdition).toBe(true);
  });

  it('cross-matches distinctive single-word festivals like CasaBloco and flags prior-edition PRONAC', () => {
    const index = [
      {
        pronac: '256201',
        nome: 'CasaBloco 2026',
        coreName: extractProjectCoreName('CasaBloco 2026'),
        normalizedTokens: extractSignificantTokens('CasaBloco 2026'),
        brand: 'petrobras' as const,
        valorCaptado: 3500000,
        municipio: 'Rio de Janeiro',
        dataTermino: '2026-06-30',
      },
    ];
    const hit = matchRouanetProject(
      'BaianaSystem estreia show de carnaval na CasaBloco 2027, no Jockey Club',
      index,
      '2027-01-14',
    );
    expect(hit?.project.pronac).toBe('256201');
    expect(hit?.project.brand).toBe('petrobras');
    expect(hit?.isCurrentEdition).toBe(false);
  });

  it('matches Seleção Petrobras Cultural 2026 projects', () => {
    const spc = [
      {
        id: 'spc2026-pe-cordel',
        title: 'Cordel do Fogo Encantado: 30 Anos',
        proponente: 'Fogo Encantado',
        coreName: extractProjectCoreName('Cordel do Fogo Encantado: 30 Anos'),
        normalizedTokens: extractSignificantTokens('Cordel do Fogo Encantado: 30 Anos'),
        modality: 'Circuitos de espetáculos artísticos',
        segmento: 'Música',
        proofUrl: 'https://petrobras.com.br/pdf',
      },
    ];
    expect(
      matchSpcProject('Show Cordel do Fogo Encantado no Circo Voador', spc, '2027-06-15')?.id,
    ).toBe('spc2026-pe-cordel');
    // Não deve associar eventos anteriores a maio/2027 ao SPC 2026
    expect(
      matchSpcProject('Show Cordel do Fogo Encantado no Circo Voador', spc, '2026-12-26'),
    ).toBeNull();
  });
});

describe('isRioDeJaneiroEvent', () => {
  it('accepts Rio de Janeiro capital venues and neighborhoods', () => {
    expect(isRioDeJaneiroEvent('Festival na Marina da Glória, Rio de Janeiro')).toBe(true);
    expect(isRioDeJaneiroEvent('Show gratuito em Copacabana')).toBe(true);
    expect(isRioDeJaneiroEvent('Teatro Claro MAIS RJ')).toBe(true);
    expect(isRioDeJaneiroEvent('CasaBloco 2027 no Jockey Club Brasileiro com BaianaSystem')).toBe(
      true,
    );
  });

  it('rejects other cities and states', () => {
    expect(isRioDeJaneiroEvent('Petrobras anuncia patrocínio para o Festival de Parintins')).toBe(
      false,
    );
    expect(isRioDeJaneiroEvent('Rio das Ostras Jazz & Blues Festival')).toBe(false);
    expect(isRioDeJaneiroEvent('Festival em São Paulo no Ibirapuera')).toBe(false);
    expect(
      isRioDeJaneiroEvent('Sidney Magal é atração do CasaBloco com show gratuito no Bairro do Recife'),
    ).toBe(false);
    expect(isRioDeJaneiroEvent('Stand-up comedy em Rio Claro - SP')).toBe(false);
  });
});
