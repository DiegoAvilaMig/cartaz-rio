import { describe, expect, it } from 'vitest';
import { detectAvailabilityFromText } from './event-health-check';

describe('detectAvailabilityFromText', () => {
  it('detects cancelled events', () => {
    expect(detectAvailabilityFromText('Atenção: show cancelado pela produção').status).toBe(
      'cancelado',
    );
    expect(detectAvailabilityFromText('Comunicado de cancelamento oficial').status).toBe(
      'cancelado',
    );
  });

  it('detects postponed events', () => {
    expect(detectAvailabilityFromText('Evento adiado por motivo de força maior').status).toBe(
      'adiado',
    );
  });

  it('detects sold-out events', () => {
    expect(detectAvailabilityFromText('Ingressos esgotados para esta sessão').status).toBe(
      'esgotado',
    );
    expect(detectAvailabilityFromText('SOLD OUT — últimos lugares vendidos').status).toBe(
      'esgotado',
    );
  });

  it('returns ativo for regular event pages', () => {
    expect(detectAvailabilityFromText('Garanta seus ingressos para o show no sábado').status).toBe(
      'ativo',
    );
  });
});
