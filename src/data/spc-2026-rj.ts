import type { EventCategory } from '@/types/event';

/**
 * Projetos do Rio de Janeiro extraídos diretamente do PDF oficial:
 * "Seleção Petrobras Cultural 2026 — Projetos Selecionados" (divulgação 15/12/2026, 25 páginas, 140 projetos).
 * Fonte oficial: https://petrobras.com.br/documents/2677942/44704038/SPC2026+-+PDF+de+divulga%C3%A7%C3%A3o+dos+selecionados.pdf
 * Nota do regulamento (pág. 2): os projetos poderão ser iniciados a partir de maio de 2027, após assinatura do contrato.
 */
export const SPC_2026_PDF_URL =
  'https://petrobras.com.br/documents/2677942/44704038/SPC2026+-+PDF+de+divulga%C3%A7%C3%A3o+dos+selecionados.pdf';

export const SPC_2026_PORTAL_URL =
  'https://petrobras.com.br/cultural/selecoes-publicas-culturais';

export interface Spc2026Project {
  id: string;
  title: string;
  proponente: string;
  modality: string;
  segmento: string;
  ufOrigem: string;
  ufsAtividades: string[];
  category: EventCategory;
  venueHint?: string;
  neighborhoodHint?: string;
  regionHint?: 'centro-lapa' | 'zona-sul' | 'barra-oeste';
  featuredInAgenda?: boolean;
}

export const SPC_2026_RJ_PROJECTS: Spc2026Project[] = [
  // ── Origem RJ com atividades no RJ (págs. 18-20 do PDF oficial) ──
  {
    id: 'spc2026-rj-fundicao-progresso',
    title: 'Plano Anual Fundição Progresso',
    proponente: 'Viva Brasil',
    modality: 'Espaços e instituições artístico-culturais e de memória',
    segmento: 'Outros',
    ufOrigem: 'RJ',
    ufsAtividades: ['MT', 'RJ', 'SC', 'BA', 'PA'],
    category: 'festival',
    venueHint: 'Fundição Progresso',
    neighborhoodHint: 'Lapa',
    regionHint: 'centro-lapa',
    featuredInAgenda: true,
  },
  {
    id: 'spc2026-rj-cia-dos-atores',
    title: 'Cia. dos Atores – 40 Anos',
    proponente: 'Cucaracha Produções Artísticas',
    modality: 'Grupos e coletivos artístico-culturais',
    segmento: 'Teatro',
    ufOrigem: 'RJ',
    ufsAtividades: ['MG', 'RJ', 'DF', 'AM'],
    category: 'teatro',
    neighborhoodHint: 'Centro / Zona Sul',
    regionHint: 'centro-lapa',
    featuredInAgenda: true,
  },
  {
    id: 'spc2026-rj-casa-escrevivencia',
    title: 'Casa Escrevivência',
    proponente: 'Casa Escrevivência',
    modality: 'Espaços e instituições artístico-culturais e de memória',
    segmento: 'Literatura',
    ufOrigem: 'RJ',
    ufsAtividades: ['RJ'],
    category: 'exposicao-cinema',
    venueHint: 'Casa Escrevivência',
    neighborhoodHint: 'Centro / Santa Teresa',
    regionHint: 'centro-lapa',
    featuredInAgenda: true,
  },
  {
    id: 'spc2026-rj-trilogia-matriarcas',
    title: 'Trilogia Matriarcas - Da Obra de Helena Theodoro',
    proponente: 'VM Produções Artísticas LTDA',
    modality: 'Circuitos de espetáculos artísticos',
    segmento: 'Teatro',
    ufOrigem: 'RJ',
    ufsAtividades: ['RS', 'RJ', 'DF', 'BA', 'AM'],
    category: 'teatro',
    featuredInAgenda: true,
  },
  {
    id: 'spc2026-rj-pequenos-futuros-pretos',
    title: 'Pequenos Futuros Pretos – Circuito Nacional de Teatro, Literatura e Formação para as Infâncias',
    proponente: 'Júnior Dantas Produções LTDA',
    modality: 'Circuitos de espetáculos artísticos',
    segmento: 'Teatro',
    ufOrigem: 'RJ',
    ufsAtividades: ['RN', 'PR', 'PB', 'RJ', 'PA', 'ES'],
    category: 'teatro',
    featuredInAgenda: true,
  },
  {
    id: 'spc2026-rj-hetero-sigilo',
    title: 'Hétero Sigilo',
    proponente: 'O Delirante Produções',
    modality: 'Circuitos de espetáculos artísticos',
    segmento: 'Teatro',
    ufOrigem: 'RJ',
    ufsAtividades: ['SP', 'MG', 'RJ', 'BA', 'PA', 'TO', 'AM'],
    category: 'teatro',
  },
  {
    id: 'spc2026-rj-caca-diegues',
    title: 'Cacá Diegues, Muitas Vezes Brasil - Digitalização e Exibição',
    proponente: 'Ginja Filmes',
    modality: 'Projetos de cultura digital',
    segmento: 'Audiovisual',
    ufOrigem: 'RJ',
    ufsAtividades: ['SP', 'AL', 'RJ', 'DF'],
    category: 'exposicao-cinema',
  },
  {
    id: 'spc2026-rj-hackacessivel',
    title: 'HackAcessível – Tecnologias Digitais para a Cena',
    proponente: 'MAIS',
    modality: 'Projetos de cultura digital',
    segmento: 'Teatro',
    ufOrigem: 'RJ',
    ufsAtividades: ['RJ'],
    category: 'teatro',
  },
  {
    id: 'spc2026-rj-cinenai',
    title: 'CINENAI – Programa Nacional de Projetos Audiovisuais Indígenas',
    proponente: 'Verama Produções',
    modality: 'Incubação e desenvolvimento cultural',
    segmento: 'Audiovisual',
    ufOrigem: 'RJ',
    ufsAtividades: ['RJ'],
    category: 'exposicao-cinema',
  },
  {
    id: 'spc2026-rj-makunaima-xxi',
    title: 'Makunaima XXI',
    proponente: 'Duas Mariola Filmes',
    modality: 'Produção e distribuição de longas-metragens',
    segmento: 'Audiovisual',
    ufOrigem: 'RJ',
    ufsAtividades: ['RJ'],
    category: 'exposicao-cinema',
  },
  {
    id: 'spc2026-rj-naara',
    title: 'NaÀra: Contos de Resistência',
    proponente: 'Rebuliço Studios',
    modality: 'Produção de games',
    segmento: 'Jogos eletrônicos',
    ufOrigem: 'RJ',
    ufsAtividades: ['SP', 'RJ', 'BA', 'AM'],
    category: 'esporte-tech',
  },
  {
    id: 'spc2026-rj-sunbrew',
    title: 'Sunbrew',
    proponente: 'Cotton Cat Studios',
    modality: 'Produção de games',
    segmento: 'Jogos eletrônicos',
    ufOrigem: 'RJ',
    ufsAtividades: ['GO', 'RJ', 'DF', 'AM'],
    category: 'esporte-tech',
  },

  // ── Circulações nacionais contempladas com atividades previstas no RJ (para cruzamento em bilheterias/portais) ──
  {
    id: 'spc2026-pe-cordel-fogo-encantado',
    title: 'Cordel do Fogo Encantado: 30 Anos',
    proponente: 'Fogo Encantado',
    modality: 'Circuitos de espetáculos artísticos',
    segmento: 'Música',
    ufOrigem: 'PE',
    ufsAtividades: ['GO', 'SP', 'MG', 'CE', 'RS', 'MA', 'PR', 'RJ', 'SC', 'DF', 'BA', 'AM', 'PE', 'ES'],
    category: 'show',
  },
  {
    id: 'spc2026-sp-minha-estrela-dalva',
    title: 'Minha Estrela Dalva, o Musical',
    proponente: 'Teatro Promíscuo',
    modality: 'Circuitos de espetáculos artísticos',
    segmento: 'Teatro',
    ufOrigem: 'SP',
    ufsAtividades: ['SP', 'MG', 'CE', 'RS', 'RJ', 'DF', 'PE'],
    category: 'teatro',
  },
  {
    id: 'spc2026-sp-pra-voce-hermeto',
    title: 'Pra Você, Hermeto (Grupo Nave Mãe)',
    proponente: 'Scubidu Produções',
    modality: 'Circuitos de espetáculos artísticos',
    segmento: 'Música',
    ufOrigem: 'SP',
    ufsAtividades: ['SP', 'MG', 'RJ', 'BA', 'PE'],
    category: 'show',
  },
  {
    id: 'spc2026-sp-ballet-stagium',
    title: 'Ballet Stagium 55 Anos de Existência e Resistência',
    proponente: 'Ballet Stagium',
    modality: 'Grupos e coletivos artístico-culturais',
    segmento: 'Dança',
    ufOrigem: 'SP',
    ufsAtividades: ['SP', 'MG', 'RS', 'PR', 'RJ', 'DF', 'PE'],
    category: 'teatro',
  },
  {
    id: 'spc2026-go-quasar-40-anos',
    title: 'Quasar Cia. de Dança – 40 Anos',
    proponente: 'Quasar Cia. de Dança',
    modality: 'Grupos e coletivos artístico-culturais',
    segmento: 'Dança',
    ufOrigem: 'GO',
    ufsAtividades: ['GO', 'SP', 'CE', 'RS', 'PR', 'RJ', 'PE'],
    category: 'teatro',
  },
  {
    id: 'spc2026-rs-oi-nois-aqui-traveiz',
    title: 'Ói Nóis Aqui Traveiz - 50 Anos de Arte Pública',
    proponente: 'Terreira da Tribo Produções Artísticas',
    modality: 'Grupos e coletivos artístico-culturais',
    segmento: 'Teatro',
    ufOrigem: 'RS',
    ufsAtividades: ['SP', 'RS', 'RJ', 'PE'],
    category: 'teatro',
  },
  {
    id: 'spc2026-mg-claras-musical',
    title: 'Claras - Musical Documental',
    proponente: 'Rafael Calú Artístico',
    modality: 'Circuitos de espetáculos artísticos',
    segmento: 'Teatro',
    ufOrigem: 'MG',
    ufsAtividades: ['SP', 'RS', 'PB', 'RJ', 'BA', 'PE'],
    category: 'teatro',
  },
  {
    id: 'spc2026-rs-dia-internacional-animacao',
    title: 'Dia Internacional da Animação',
    proponente: 'Making Comunicação e Cultura',
    modality: 'Festivais e mostras',
    segmento: 'Audiovisual',
    ufOrigem: 'RS',
    ufsAtividades: ['RJ'],
    category: 'exposicao-cinema',
  },
];
