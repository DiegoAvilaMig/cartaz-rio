const MONTH_MAP: Record<string, number> = {
  jan: 1,
  janeiro: 1,
  fev: 2,
  fevereiro: 2,
  mar: 3,
  marco: 3,
  março: 3,
  abr: 4,
  abril: 4,
  mai: 5,
  maio: 5,
  jun: 6,
  junho: 6,
  jul: 7,
  julho: 7,
  ago: 8,
  agosto: 8,
  set: 9,
  setembro: 9,
  out: 10,
  outubro: 10,
  nov: 11,
  novembro: 11,
  dez: 12,
  dezembro: 12,
};

export interface ParsedDateRange {
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
}

const RIO_TZ = 'America/Sao_Paulo';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatISODate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (year < 2000 || year > 2100) return null;
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function getRioParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: RIO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const rawHour = get('hour');
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: get('minute'),
    second: get('second'),
  };
}

export function getRioTodayISO(now: Date = new Date()): string {
  const { year, month, day } = getRioParts(now);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Converte uma data/hora local em America/Sao_Paulo para instante UTC.
 * Funciona de forma determinística usando o offset real da timezone na data informada.
 */
function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute = 0,
  second = 0,
): Date {
  // Chute inicial assumindo UTC-3 (padrão BRT, sem horário de verão desde 2019)
  let guess = new Date(Date.UTC(year, month - 1, day, hour + 3, minute, second));
  const observed = getRioParts(guess);
  const desiredAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const observedAsUtc = Date.UTC(
    observed.year,
    observed.month - 1,
    observed.day,
    observed.hour,
    observed.minute,
    observed.second,
  );
  const diffMs = desiredAsUtc - observedAsUtc;
  if (diffMs !== 0) {
    guess = new Date(guess.getTime() + diffMs);
  }
  return guess;
}

/**
 * Retorna o último corte das 07:00 America/Sao_Paulo já ocorrido.
 * Se agora for >= 07:00 BRT, retorna 07:00 BRT de hoje.
 * Se agora for < 07:00 BRT, retorna 07:00 BRT de ontem.
 */
export function getTodayCutoff7amBRT(now: Date = new Date()): Date {
  const parts = getRioParts(now);
  const todayAt7 = zonedTimeToUtc(parts.year, parts.month, parts.day, 7, 0, 0);
  if (now.getTime() >= todayAt7.getTime()) {
    return todayAt7;
  }
  const prev = new Date(Date.UTC(parts.year, parts.month - 1, parts.day - 1));
  return zonedTimeToUtc(prev.getUTCFullYear(), prev.getUTCMonth() + 1, prev.getUTCDate(), 7, 0, 0);
}

/**
 * Retorna o próximo instante 07:00 America/Sao_Paulo após `now`.
 */
export function getNextScheduled7amBRT(now: Date = new Date()): Date {
  const parts = getRioParts(now);
  const todayAt7 = zonedTimeToUtc(parts.year, parts.month, parts.day, 7, 0, 0);
  if (now.getTime() < todayAt7.getTime()) {
    return todayAt7;
  }
  const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  return zonedTimeToUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 7, 0, 0);
}

/**
 * Dia da semana no horário do Rio de Janeiro (0 = dom, 1 = seg, ..., 3 = quarta, ..., 6 = sáb).
 */
export function getRioWeekday(now: Date = new Date()): number {
  const { year, month, day } = getRioParts(now);
  return new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
}

export function isRioWednesday(now: Date = new Date()): boolean {
  return getRioWeekday(now) === 3;
}

/**
 * Retorna a próxima quarta-feira às 07:00 America/Sao_Paulo após `now`.
 * Se hoje for quarta antes das 07:00 BRT, retorna hoje às 07:00 BRT.
 */
export function getNextWednesday7amBRT(now: Date = new Date()): Date {
  const parts = getRioParts(now);
  const weekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12)).getUTCDay();
  let daysAhead = (3 - weekday + 7) % 7;

  if (daysAhead === 0) {
    const todayAt7 = zonedTimeToUtc(parts.year, parts.month, parts.day, 7, 0, 0);
    if (now.getTime() < todayAt7.getTime()) {
      return todayAt7;
    }
    daysAhead = 7;
  }

  const target = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + daysAhead));
  return zonedTimeToUtc(
    target.getUTCFullYear(),
    target.getUTCMonth() + 1,
    target.getUTCDate(),
    7,
    0,
    0,
  );
}

/**
 * Retorna a quarta-feira às 07:00 America/Sao_Paulo mais recente já ocorrida (<= `now`).
 */
export function getLastWednesdayCutoff7amBRT(now: Date = new Date()): Date {
  const parts = getRioParts(now);
  const weekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12)).getUTCDay();
  let daysBack = (weekday - 3 + 7) % 7;

  if (daysBack === 0) {
    const todayAt7 = zonedTimeToUtc(parts.year, parts.month, parts.day, 7, 0, 0);
    if (now.getTime() >= todayAt7.getTime()) {
      return todayAt7;
    }
    daysBack = 7;
  }

  const target = new Date(Date.UTC(parts.year, parts.month - 1, parts.day - daysBack));
  return zonedTimeToUtc(
    target.getUTCFullYear(),
    target.getUTCMonth() + 1,
    target.getUTCDate(),
    7,
    0,
    0,
  );
}

function inferYear(month: number, day: number, referenceDate: Date): number {
  const ref = getRioParts(referenceDate);
  // Se a data sem ano está mais de 3 meses no passado em relação ao mês de referência, assume próximo ano
  if (month < ref.month - 3 || (month === ref.month - 3 && day < ref.day)) {
    return ref.year + 1;
  }
  return ref.year;
}

function normalizeYear(rawYear: string | undefined, month: number, day: number, ref: Date): number {
  if (!rawYear) return inferYear(month, day, ref);
  const n = Number(rawYear);
  if (rawYear.length === 2) return 2000 + n;
  return n;
}

/**
 * Faz o parse de datas em português brasileiro encontradas em sites culturais do RJ.
 * Exemplos:
 * - "2027-01-15"
 * - "08 a 31 de janeiro de 2027"
 * - "26 de dezembro"
 * - "26/12 a 03/01"
 * - "8/3/26"
 * - "09/01/2027"
 */
export function parseBrazilianDateRange(
  rawText: string,
  referenceDate: Date = new Date(),
): ParsedDateRange | null {
  if (!rawText) return null;
  const text = rawText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');

  // 1) ISO YYYY-MM-DD (opcionalmente com intervalo)
  const isoRange = text.match(/(\d{4})-(\d{2})-(\d{2})(?:\s*(?:a|ate|-|–|—)\s*(\d{4})-(\d{2})-(\d{2}))?/);
  if (isoRange) {
    const startDate = formatISODate(Number(isoRange[1]), Number(isoRange[2]), Number(isoRange[3]));
    if (!startDate) return null;
    if (isoRange[4]) {
      const endDate = formatISODate(Number(isoRange[4]), Number(isoRange[5]), Number(isoRange[6]));
      return endDate && endDate > startDate ? { startDate, endDate } : { startDate };
    }
    return { startDate };
  }

  const monthNamesPattern = 'janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez';

  // 2) "08 a 31 de janeiro (de 2027)?"
  const sameMonthRange = new RegExp(
    `\\b(\\d{1,2})\\s*(?:a|ate|-|–|—|e)\\s*(\\d{1,2})\\s*de\\s*(${monthNamesPattern})\\b(?:\\s*(?:de|\\/)\\s*(\\d{4}|\\d{2}))?`,
  );
  const mSame = text.match(sameMonthRange);
  if (mSame) {
    const d1 = Number(mSame[1]);
    const d2 = Number(mSame[2]);
    const month = MONTH_MAP[mSame[3]];
    if (month) {
      const year = normalizeYear(mSame[4], month, d1, referenceDate);
      const startDate = formatISODate(year, month, d1);
      const endDate = formatISODate(year, month, d2);
      if (startDate) {
        return endDate && endDate > startDate ? { startDate, endDate } : { startDate };
      }
    }
  }

  // 3) "26 de dezembro (de 2026)? a 03 de janeiro (de 2027)?"
  const crossMonthRange = new RegExp(
    `\\b(\\d{1,2})\\s*de\\s*(${monthNamesPattern})\\b(?:\\s*(?:de|\\/)\\s*(\\d{4}|\\d{2}))?\\s*(?:a|ate|-|–|—)\\s*(\\d{1,2})\\s*de\\s*(${monthNamesPattern})\\b(?:\\s*(?:de|\\/)\\s*(\\d{4}|\\d{2}))?`,
  );
  const mCross = text.match(crossMonthRange);
  if (mCross) {
    const d1 = Number(mCross[1]);
    const mon1 = MONTH_MAP[mCross[2]];
    const d2 = Number(mCross[4]);
    const mon2 = MONTH_MAP[mCross[5]];
    if (mon1 && mon2) {
      const y1 = normalizeYear(mCross[3], mon1, d1, referenceDate);
      let y2 = mCross[6] ? normalizeYear(mCross[6], mon2, d2, referenceDate) : y1;
      if (!mCross[6] && mon2 < mon1) y2 = y1 + 1;
      const startDate = formatISODate(y1, mon1, d1);
      const endDate = formatISODate(y2, mon2, d2);
      if (startDate) {
        return endDate && endDate > startDate ? { startDate, endDate } : { startDate };
      }
    }
  }

  // 4) "26/12/2026 a 03/01/2027" ou "26/12 a 03/01"
  const slashRange = text.match(
    /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\s*(?:a|ate|-|–|—)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/,
  );
  if (slashRange) {
    const d1 = Number(slashRange[1]);
    const mon1 = Number(slashRange[2]);
    const d2 = Number(slashRange[4]);
    const mon2 = Number(slashRange[5]);
    const y1 = normalizeYear(slashRange[3], mon1, d1, referenceDate);
    let y2 = slashRange[6] ? normalizeYear(slashRange[6], mon2, d2, referenceDate) : y1;
    if (!slashRange[6] && mon2 < mon1) y2 = y1 + 1;
    const startDate = formatISODate(y1, mon1, d1);
    const endDate = formatISODate(y2, mon2, d2);
    if (startDate) {
      return endDate && endDate > startDate ? { startDate, endDate } : { startDate };
    }
  }

  // 4b) "9 a 31/1" ou "12 a 16/01/2027" (dia inicial sem barra + dia/mês final)
  const sameMonthSlashRange = text.match(
    /\b(\d{1,2})\s*(?:a|ate|-|–|—|e)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/,
  );
  if (sameMonthSlashRange) {
    const d1 = Number(sameMonthSlashRange[1]);
    const d2 = Number(sameMonthSlashRange[2]);
    const mon = Number(sameMonthSlashRange[3]);
    const y = normalizeYear(sameMonthSlashRange[4], mon, d1, referenceDate);
    const startDate = formatISODate(y, mon, d1);
    const endDate = formatISODate(y, mon, d2);
    if (startDate) {
      return endDate && endDate > startDate ? { startDate, endDate } : { startDate };
    }
  }

  // 5 & 6) Datas isoladas em ordem de aparição no texto (suporta "em 9/1 ... até 28 de fevereiro")
  const singleTextRe = new RegExp(
    `\\b(\\d{1,2})\\s*(?:de\\s*)?(${monthNamesPattern})\\b(?:\\s*(?:de|\\/)\\s*(\\d{4}|\\d{2}))?`,
    'g',
  );
  const singleSlashRe = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/g;

  const candidates: Array<{ index: number; date: string; precededByAte: boolean }> = [];

  for (const m of text.matchAll(singleTextRe)) {
    const d = Number(m[1]);
    const mon = MONTH_MAP[m[2]];
    if (!mon) continue;
    const y = normalizeYear(m[3], mon, d, referenceDate);
    const iso = formatISODate(y, mon, d);
    if (!iso) continue;
    const idx = m.index ?? 0;
    const before = text.slice(Math.max(0, idx - 12), idx);
    candidates.push({ index: idx, date: iso, precededByAte: /\bate\s+(?:o\s+dia\s+|dia\s+)?$/.test(before) });
  }

  for (const m of text.matchAll(singleSlashRe)) {
    const d = Number(m[1]);
    const mon = Number(m[2]);
    const y = normalizeYear(m[3], mon, d, referenceDate);
    const iso = formatISODate(y, mon, d);
    if (!iso) continue;
    const idx = m.index ?? 0;
    const before = text.slice(Math.max(0, idx - 12), idx);
    candidates.push({ index: idx, date: iso, precededByAte: /\bate\s+(?:o\s+dia\s+|dia\s+)?$/.test(before) });
  }

  candidates.sort((a, b) => a.index - b.index);

  if (candidates.length > 0) {
    const first = candidates[0];
    // Se existe um segundo candidato precedido por "até" dentro de ~200 caracteres e posterior à data inicial, forma intervalo
    const ateEnd = candidates.find(
      (c) =>
        c.index > first.index &&
        c.index - first.index <= 220 &&
        c.precededByAte &&
        c.date > first.date,
    );
    if (ateEnd) {
      return { startDate: first.date, endDate: ateEnd.date };
    }
    return { startDate: first.date };
  }

  return null;
}
