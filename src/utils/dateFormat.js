/**
 * Перетворення дати ISO (YYYY-MM-DD) у формат ДД.ММ.РРРР
 */
export function formatDateUA(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '—';
  const clean = isoDate.split('T')[0];
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  const [year, month, day] = parts;
  return `${day}.${month}.${year}`;
}

/**
 * Перетворення місяця (YYYY-MM) у формат ММ.РРРР
 */
export function formatMonthUA(isoMonth) {
  if (!isoMonth || typeof isoMonth !== 'string') return '—';
  const parts = isoMonth.split('-');
  if (parts.length !== 2) return isoMonth;
  const [year, month] = parts;
  return `${month}.${year}`;
}