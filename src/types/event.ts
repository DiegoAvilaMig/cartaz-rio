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

export type SyncSourceGroup =
  | 'bilheterias'
  | 'leis-incentivo'
  | 'empresas-portais'
  | 'espacos-fixos';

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
  source: EventSource;
  scrapedAt?: string;
  discoveredAt?: string;
  isNewToday?: boolean;
  discoverySource?: string;
  sponsorshipEvidence?: string;
  pronac?: string;
  confidence?: 'alta' | 'media';
}

export interface SyncSourceReport {
  sourceId: string;
  sourceName: string;
  brand: Brand | 'ambas';
  group: SyncSourceGroup;
  status: 'ok' | 'empty' | 'error';
  checkedCount?: number;
  foundCount: number;
  addedCount: number;
  errorMessage?: string;
  durationMs: number;
}

export interface SyncMetadata {
  lastSyncAt: string | null;
  lastScheduledSyncAt: string | null;
  nextScheduledSyncAt: string;
  lastExecutionId?: string;
  totalScraped: number;
  newEventsCount: number;
  sources: SyncSourceReport[];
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

export const SYNC_GROUP_LABELS: Record<SyncSourceGroup, string> = {
  bilheterias: 'Bilheterias',
  'leis-incentivo': 'Leis de Incentivo',
  'empresas-portais': 'Empresas & Portais',
  'espacos-fixos': 'Espaços Fixos',
};
