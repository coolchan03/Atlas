/** Every open dated item of the business, soonest first. Pure. */
import { dayText, type Client } from './clients';
import { finishedStatus, isOpen, kindDef, type BusinessRecord } from './register';

export interface AgendaEntry { id: string; day: string; title: string; type: 'deadline' | 'post' | 'work'; clientId?: string; /** The status a press sets; absent where the item cannot be finished. */ closeAs?: string }

/** Overdue, the next seven days, and everything after. */
export function agendaGroups(entries: AgendaEntry[], today: string): Array<[label: string, entries: AgendaEntry[]]> {
  const week = dayText(new Date(`${today}T12:00:00`).getTime() + 7 * 86_400_000);
  const groups: Array<[string, AgendaEntry[]]> = [
    ['Overdue', entries.filter((e) => e.day < today)],
    ['Next 7 days', entries.filter((e) => e.day >= today && e.day <= week)],
    ['Later', entries.filter((e) => e.day > week)],
  ];
  return groups.filter(([, list]) => list.length);
}

export function agendaOf(clients: Client[], records: BusinessRecord[]): AgendaEntry[] {
  return [
    ...clients.flatMap((c) => c.deadlines.filter((d) => !d.done).map((d): AgendaEntry => ({ id: d.id, day: dayText(d.due), title: `${c.name}: ${d.label}`, type: 'deadline', clientId: c.id, closeAs: 'Done' }))),
    ...records.filter((r) => isOpen(r) && r.due && r.kind !== 'template').map((r): AgendaEntry => ({ id: r.id, day: r.due, title: `${kindDef(r.kind).label}: ${r.title}`, type: r.kind === 'post' ? 'post' : 'work', closeAs: finishedStatus(r.kind) })),
  ].sort((a, b) => a.day.localeCompare(b.day));
}
