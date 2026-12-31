/**
 * The calendar day where the person is, as YYYY-MM-DD. For moments in time only ("today", when a file was saved):
 * toISOString() gives the day in London, which is already tomorrow on an American evening.
 */
export function localDay(at: number | Date = new Date()): string {
  const d = typeof at === 'number' ? new Date(at) : at;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
