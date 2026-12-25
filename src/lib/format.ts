const SHORT_MONTHS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

const LONG_MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export function formatEventDateCompact(startDate: string, endDate?: string): {
  primary: string;
  secondary: string;
} {
  const [y1, m1, d1] = startDate.split('-').map(Number);
  const shortM1 = SHORT_MONTHS[m1 - 1] ?? String(m1);

  if (!endDate || endDate === startDate) {
    const dt = new Date(Date.UTC(y1, m1 - 1, d1, 12));
    const wd = WEEKDAYS_SHORT[dt.getUTCDay()] ?? '';
    return {
      primary: `${String(d1).padStart(2, '0')} ${shortM1}`,
      secondary: `${wd} · ${y1}`,
    };
  }

  const [y2, m2, d2] = endDate.split('-').map(Number);
  const shortM2 = SHORT_MONTHS[m2 - 1] ?? String(m2);
  if (y1 === y2 && m1 === m2) {
    return {
      primary: `${String(d1).padStart(2, '0')}–${String(d2).padStart(2, '0')} ${shortM1}`,
      secondary: `${y1}`,
    };
  }

  return {
    primary: `${String(d1).padStart(2, '0')} ${shortM1}–${String(d2).padStart(2, '0')} ${shortM2}`,
    secondary: y1 === y2 ? `${y1}` : `${y1}/${String(y2).slice(-2)}`,
  };
}

export function formatEventDateFull(startDate: string, endDate?: string): string {
  const [y1, m1, d1] = startDate.split('-').map(Number);
  const longM1 = LONG_MONTHS[m1 - 1] ?? String(m1);

  if (!endDate || endDate === startDate) {
    return `${d1} de ${longM1} de ${y1}`;
  }

  const [y2, m2, d2] = endDate.split('-').map(Number);
  const longM2 = LONG_MONTHS[m2 - 1] ?? String(m2);
  if (y1 === y2 && m1 === m2) {
    return `${d1} a ${d2} de ${longM1} de ${y1}`;
  }
  if (y1 === y2) {
    return `${d1} de ${longM1} a ${d2} de ${longM2} de ${y1}`;
  }
  return `${d1} de ${longM1} de ${y1} a ${d2} de ${longM2} de ${y2}`;
}

export function formatRioDateTime(iso: string | null): string {
  if (!iso) return 'Ainda não sincronizado';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}
