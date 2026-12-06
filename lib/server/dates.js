const KOLKATA_TZ = 'Asia/Kolkata';

export function getKolkataDateParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: KOLKATA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
  };
}

export function getKolkataDateStr(date = new Date()) {
  const { year, month, day } = getKolkataDateParts(date);
  return `${year}-${month}-${day}`;
}

export function getKolkataYearMonth(date = new Date()) {
  const { year, month } = getKolkataDateParts(date);
  return `${year}${month}`;
}
