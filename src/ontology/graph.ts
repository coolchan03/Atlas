/**
 * The ontology: things Atlas knows about across chats (people, projects, places, organisations, other things) and named links between
 * them, such as "Mara works on Lighthouse". Pure functions over a plain object, so the store, the tool and the screen share them.
 */
export type ThingKind = 'person' | 'project' | 'place' | 'organisation' | 'thing';
export const THING_KINDS: ThingKind[] = ['person', 'project', 'place', 'organisation', 'thing'];

export interface Thing { id: string; name: string; kind: ThingKind; note?: string; updatedAt: number }
export interface Link { from: string; relation: string; to: string }
export interface Graph { things: Thing[]; links: Link[] }

export const MAX_THINGS = 500;
export const MAX_LINKS = 2000;
export const emptyGraph = (): Graph => ({ things: [], links: [] });

const key = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');
export const idOf = (name: string): string => key(name).replace(/[^a-z0-9 ]/g, '').replace(/ /g, '-').slice(0, 60) || 'thing';
export const kindOf = (value: unknown): ThingKind => (THING_KINDS.includes(value as ThingKind) ? (value as ThingKind) : 'thing');

export function findThing(g: Graph, name: string): Thing | undefined {
  const k = key(name);
  return g.things.find((t) => key(t.name) === k) ?? g.things.find((t) => t.id === idOf(name));
}

/** Adds a thing, or updates its kind and note when one of that name is known. */
export function addThing(g: Graph, input: { name: string; kind?: ThingKind; note?: string }, now = Date.now()): Graph {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error('A thing needs a name.');
  const known = findThing(g, name);
  if (known) {
    const next = { ...known, kind: input.kind ?? known.kind, note: input.note?.trim() ? input.note.trim().slice(0, 500) : known.note, updatedAt: now };
    return { ...g, things: g.things.map((t) => (t.id === known.id ? next : t)) };
  }
  if (g.things.length >= MAX_THINGS) throw new Error(`The ontology holds ${MAX_THINGS} things at most. Remove some first.`);
  let id = idOf(name);
  for (let n = 2; g.things.some((t) => t.id === id); n++) id = `${idOf(name)}-${n}`;
  return { ...g, things: [...g.things, { id, name, kind: input.kind ?? 'thing', note: input.note?.trim().slice(0, 500) || undefined, updatedAt: now }] };
}

/** Links two things by a named relation, adding either thing when it is new. A link that already exists is kept once. */
export function linkThings(g: Graph, link: { from: string; relation: string; to: string }): Graph {
  const relation = link.relation.trim().toLowerCase().slice(0, 40);
  if (!relation) throw new Error('A link needs a relation, such as "works on".');
  let next = findThing(g, link.from) ? g : addThing(g, { name: link.from });
  next = findThing(next, link.to) ? next : addThing(next, { name: link.to });
  const from = findThing(next, link.from)!.id;
  const to = findThing(next, link.to)!.id;
  if (from === to) throw new Error('A thing cannot be linked to itself.');
  if (next.links.some((l) => l.from === from && l.to === to && l.relation === relation)) return next;
  if (next.links.length >= MAX_LINKS) throw new Error(`The ontology holds ${MAX_LINKS} links at most.`);
  return { ...next, links: [...next.links, { from, relation, to }] };
}

/** Removes a thing and every link that touches it, or one link when a relation and a target are named. */
export function removeThing(g: Graph, name: string, link?: { relation: string; to: string }): Graph {
  const thing = findThing(g, name);
  if (!thing) throw new Error(`Nothing called "${name}" is in the ontology.`);
  if (link) {
    const to = findThing(g, link.to);
    const relation = link.relation.trim().toLowerCase();
    return { ...g, links: g.links.filter((l) => !(l.from === thing.id && l.to === to?.id && l.relation === relation)) };
  }
  return { things: g.things.filter((t) => t.id !== thing.id), links: g.links.filter((l) => l.from !== thing.id && l.to !== thing.id) };
}

/** What is known about one thing, as lines: its kind and note, then each link in both directions. */
export function describeThing(g: Graph, name: string): string {
  const thing = findThing(g, name);
  if (!thing) return `Nothing called "${name}" is in the ontology yet.`;
  const nameOf = (id: string) => g.things.find((t) => t.id === id)?.name ?? id;
  const note = thing.note ? `: ${thing.note}` : '';
  const lines = [`${thing.name} (${thing.kind})${note}`];
  for (const l of g.links) {
    if (l.from === thing.id) lines.push(`- ${thing.name} ${l.relation} ${nameOf(l.to)}`);
    else if (l.to === thing.id) lines.push(`- ${nameOf(l.from)} ${l.relation} ${thing.name}`);
  }
  if (lines.length === 1) lines.push('No links yet.');
  return lines.join('\n');
}

/** Every thing, by kind, with how many links it has. */
export function listThings(g: Graph, kind?: ThingKind): string {
  const things = g.things.filter((t) => !kind || t.kind === kind).sort((a, b) => a.name.localeCompare(b.name));
  if (!things.length) return kind ? `No ${kind} is in the ontology yet.` : 'The ontology is empty.';
  const count = (id: string) => g.links.filter((l) => l.from === id || l.to === id).length;
  return things.map((t) => `${t.name} (${t.kind}, ${count(t.id)} link${count(t.id) === 1 ? '' : 's'})`).join('\n');
}

/** Checks a saved graph read back from storage, dropping anything malformed and links to missing things. */
export function validGraph(value: unknown): Graph {
  const v = value as Partial<Graph> | null;
  const things = (Array.isArray(v?.things) ? v!.things : []).filter((t): t is Thing => !!t && typeof t.id === 'string' && typeof t.name === 'string')
    .map((t) => ({ ...t, kind: kindOf(t.kind), updatedAt: Number(t.updatedAt) || 0 })).slice(0, MAX_THINGS);
  const ids = new Set(things.map((t) => t.id));
  const links = (Array.isArray(v?.links) ? v!.links : []).filter((l): l is Link => !!l && ids.has(l.from) && ids.has(l.to) && typeof l.relation === 'string').slice(0, MAX_LINKS);
  return { things, links };
}
