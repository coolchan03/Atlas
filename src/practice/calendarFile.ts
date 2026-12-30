/** Open deadlines and dated records as a calendar file any calendar app can read. Pure. */
import { dayText, type Client } from './clients';
import { isOpen, type BusinessRecord } from './register';

const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const compact = (day: string) => day.replace(/-/g, '');
const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export function calendarFile(clients: Client[], records: BusinessRecord[], now = Date.now()): { text: string; count: number } {
  const events = [
    ...clients.flatMap((c) => c.deadlines.filter((d) => !d.done).map((d) => ({ id: d.id, day: dayText(d.due), title: `${c.name}: ${d.label}` }))),
    ...records.filter((r) => isOpen(r) && r.due && r.kind !== 'template').map((r) => ({ id: r.id, day: r.due, title: r.title })),
  ].sort((a, b) => a.day.localeCompare(b.day));
  const stamp = `${new Date(now).toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Atlantis//Business//EN',
    ...events.flatMap((e) => ['BEGIN:VEVENT', `UID:${e.id}@atlantis`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${compact(e.day)}`, `DTEND;VALUE=DATE:${compact(nextDay(e.day))}`, `SUMMARY:${escape(e.title)}`, 'END:VEVENT']),
    'END:VCALENDAR'];
  return { text: `${lines.join('\r\n')}\r\n`, count: events.length };
}
