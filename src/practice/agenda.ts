/** Every open dated item of the business, soonest first. Pure. */
import { dayText, type Client } from './clients';
import { isOpen, kindDef, type BusinessRecord } from './register';

export interface AgendaEntry { id: string; day: string; title: string; type: 'deadline' | 'post' | 'work' }

export function agendaOf(clients: Client[], records: BusinessRecord[]): AgendaEntry[] {
  return [
    ...clients.flatMap((c) => c.deadlines.filter((d) => !d.done).map((d): AgendaEntry => ({ id: d.id, day: dayText(d.due), title: `${c.name}: ${d.label}`, type: 'deadline' }))),
    ...records.filter((r) => isOpen(r) && r.due && r.kind !== 'template').map((r): AgendaEntry => ({ id: r.id, day: r.due, title: `${kindDef(r.kind).label}: ${r.title}`, type: r.kind === 'post' ? 'post' : 'work' })),
  ].sort((a, b) => a.day.localeCompare(b.day));
}
