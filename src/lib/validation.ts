import { z } from 'zod';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const manualEventSchema = z
  .object({
    title: z.string().trim().min(2, 'Informe o nome do evento').max(140),
    subtitle: z.string().trim().max(160).optional().or(z.literal('')),
    brand: z.enum(['claro', 'petrobras']),
    sponsorshipType: z.enum(['fixo', 'pontual']),
    category: z.enum([
      'show',
      'teatro',
      'festival',
      'musica-classica',
      'exposicao-cinema',
      'esporte-tech',
    ]),
    venueId: z.string().trim().optional().or(z.literal('')),
    venueName: z.string().trim().min(2, 'Informe o local').max(140),
    neighborhood: z.string().trim().min(2, 'Informe o bairro').max(80),
    region: z.enum(['centro-lapa', 'zona-sul', 'barra-oeste', 'outra']),
    startDate: z.string().regex(isoDateRegex, 'Use o formato AAAA-MM-DD'),
    endDate: z.string().regex(isoDateRegex, 'Use o formato AAAA-MM-DD').optional().or(z.literal('')),
    timeLabel: z.string().trim().max(60).optional().or(z.literal('')),
    priceInfo: z.string().trim().max(120).optional().or(z.literal('')),
    description: z.string().trim().min(4, 'Adicione uma breve descrição').max(600),
    url: z.string().trim().url('Informe um link válido (https://...)'),
    sponsorshipProofUrl: z.string().trim().url('Link de prova inválido').optional().or(z.literal('')),
    sponsorshipEvidence: z.string().trim().max(260).optional().or(z.literal('')),
    certeza: z.enum(['confirmado', 'provavel', 'suposicao']).optional().default('confirmado'),
    tags: z.array(z.string().trim().min(1).max(32)).max(10).optional().default([]),
    status: z
      .enum(['confirmado', 'temporada-anual', 'em-recesso', 'pausa-2027'])
      .optional()
      .default('confirmado'),
  })
  .refine(
    (data) => !data.endDate || data.endDate >= data.startDate,
    {
      message: 'A data final não pode ser anterior à data inicial',
      path: ['endDate'],
    },
  );

export type ManualEventInput = z.infer<typeof manualEventSchema>;
