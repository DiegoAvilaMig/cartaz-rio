export type Brand = 'claro' | 'petrobras';

export type SponsorshipType = 'fixo' | 'pontual';

export type EventCategory =
  | 'show'
  | 'teatro'
  | 'festival'
  | 'musica-classica'
  | 'exposicao-cinema'
  | 'esporte-tech';

export type Region = 'centro-lapa' | 'zona-sul' | 'barra-oeste' | 'outra';

export type EventSource = 'seed' | 'scraper' | 'manual';

export type EventStatus =
  | 'confirmado'
  | 'temporada-anual'
  | 'em-recesso'
  | 'pausa-2027';

export type EventCertainty = 'confirmado' | 'provavel' | 'suposicao';

export type SyncSourceGroup =
  | 'bilheterias'
  | 'leis-incentivo'
  | 'empresas-portais'
  | 'espacos-fixos';

export type SyncSourceStatus = 'ok' | 'empty' | 'blocked' | 'error';

export type SyncMode = 'daily-light' | 'weekly-deep';

export type EventAvailabilityStatus = 'ativo' | 'esgotado' | 'cancelado' | 'adiado';

export interface Venue {
  id: string;
  name: string;
  brand: Brand;
  neighborhood: string;
  region: Region;
  address: string;
  description: string;
  websiteUrl: string;
  ticketsUrl?: string;
  sponsorshipNote: string;
  scraperId?: string;
}

export interface CulturalEvent {
  id: string;
  title: string;
  subtitle?: string;
  brand: Brand;
  sponsorshipType: SponsorshipType;
  category: EventCategory;
  venueId?: string;
  venueName: string;
  neighborhood: string;
  region: Region;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  timeLabel?: string;
  priceInfo?: string;
  description: string;
  url: string;
  tags: string[];
  status: EventStatus;
  certeza: EventCertainty;
  verifiedAt?: string;
  sponsorshipProofUrl?: string;
  discoverySources?: string[];
  assumptionBaseYear?: number;
  assumptionNote?: string;
  source: EventSource;
  scrapedAt?: string;
  discoveredAt?: string;
  isNewToday?: boolean;
  discoverySource?: string;
  sponsorshipEvidence?: string;
  pronac?: string;
  confidence?: 'alta' | 'media';
  availabilityStatus?: EventAvailabilityStatus;
  availabilityNote?: string;
}

export interface SyncSourceReport {
  sourceId: string;
  sourceName: string;
  brand: Brand | 'ambas';
  group: SyncSourceGroup;
  status: SyncSourceStatus;
  method?: string;
  windowDays?: number;
  httpStatus?: number;
  checkedCount?: number;
  foundCount: number;
  addedCount: number;
  promotedCount?: number;
  errorMessage?: string;
  subSourceNotes?: string[];
  durationMs: number;
}

export interface SyncRunIssue {
  sourceId: string;
  sourceName: string;
  status: 'blocked' | 'error';
  reason: string;
}

export interface SyncRunHistoryEntry {
  runAt: string;
  scheduled: boolean;
  mode?: SyncMode;
  durationMs: number;
  totalSources: number;
  okSources: number;
  emptySources: number;
  blockedSources: number;
  errorSources: number;
  totalChecked: number;
  totalScraped: number;
  newEventsCount: number;
  promotedCount: number;
  promotedTitles: string[];
  verifiedUpcomingCount?: number;
  flaggedEventsCount?: number;
  issues: SyncRunIssue[];
}

export interface SyncMetadata {
  lastSyncAt: string | null;
  lastScheduledSyncAt: string | null;
  lastMode?: SyncMode;
  lastDailyCheckAt?: string | null;
  lastWeeklyDeepSyncAt?: string | null;
  nextScheduledSyncAt: string;
  nextDailyCheckAt?: string;
  nextWeeklyDeepSyncAt?: string;
  lastExecutionId?: string;
  totalScraped: number;
  totalChecked?: number;
  newEventsCount: number;
  promotedCount?: number;
  promotedTitles?: string[];
  verifiedUpcomingCount?: number;
  flaggedEventsCount?: number;
  sources: SyncSourceReport[];
  history?: SyncRunHistoryEntry[];
}

export interface CatalogSnapshot {
  events: CulturalEvent[];
  venues: Venue[];
  syncMeta: SyncMetadata;
}

export const CATEGORY_LABELS: Record<EventCategory, string> = {
  show: 'Shows',
  teatro: 'Teatro',
  festival: 'Festivais e Festas',
  'musica-classica': 'Música Clássica',
  'exposicao-cinema': 'Exposições e Cinema',
  'esporte-tech': 'Esporte e Tech',
};

export const REGION_LABELS: Record<Region, string> = {
  'centro-lapa': 'Centro e Lapa',
  'zona-sul': 'Zona Sul',
  'barra-oeste': 'Barra e Oeste',
  outra: 'Outra região',
};

export const BRAND_LABELS: Record<Brand, string> = {
  claro: 'Claro',
  petrobras: 'Petrobras',
};

export const STATUS_LABELS: Record<EventStatus, string> = {
  confirmado: 'Confirmado',
  'temporada-anual': 'Temporada anual',
  'em-recesso': 'Em recesso',
  'pausa-2027': 'Pausa em 2027',
};

export const CERTAINTY_LABELS: Record<EventCertainty, string> = {
  confirmado: 'Confirmado',
  provavel: 'Provável',
  suposicao: 'Suposição',
};

export const CERTAINTY_DESCRIPTIONS: Record<EventCertainty, string> = {
  confirmado: 'Data oficial da edição atual + prova verificável de patrocínio Claro ou Petrobras.',
  provavel: 'Evento na agenda carioca com forte indício de patrocínio em verificação documental.',
  suposicao: 'Estimativa baseada em edições passadas; edição atual ainda sem data ou patrocínio confirmados.',
};

export const SYNC_GROUP_LABELS: Record<SyncSourceGroup, string> = {
  bilheterias: 'Bilheterias',
  'leis-incentivo': 'Leis de Incentivo',
  'empresas-portais': 'Empresas & Portais',
  'espacos-fixos': 'Espaços Fixos',
};
