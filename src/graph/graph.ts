/**
 * A personal knowledge graph kept as plain data: things (people, places, projects, ideas) and the relations between them, each fact
 * remembering where it came from. All the work (finding a name even when it is spelled differently, merging two entries that are the
 * same thing, walking from one thing to another) is done by code, so it behaves the same for any model and costs the model nothing.
 */
export interface GraphNode { id: string; name: string; type: string; aliases: string[]; notes: string }
interface GraphEdge { from: string; to: string; relation: string; source?: string }
export interface Graph { nodes: GraphNode[]; edges: GraphEdge[] }

const MAX_NODES = 5000;
const MAX_EDGES = 20_000;
const MAX_NAME = 80;

export const emptyGraph = (): Graph => ({ nodes: [], edges: [] });

/** What two spellings of a name share: lowercase, no accents, no punctuation, no "the". */
// Letters and digits of every script are kept (Chinese, Cyrillic, Arabic...); only accents, punctuation and a leading "the" are dropped.
const keyOf = (name: string): string => name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/^(the|a|an) /, '').replace(/\s+/g, ' ').trim();

export const findNode = (g: Graph, name: string): GraphNode | undefined => {
  const k = keyOf(name);
  return k ? g.nodes.find((n) => keyOf(n.name) === k || n.aliases.some((a) => keyOf(a) === k)) : undefined;
};

export interface Fact { subject: string; relation: string; object: string; subjectType?: string; objectType?: string; source?: string }

function ensureNode(g: Graph, name: string, type?: string): GraphNode | { error: string } {
  const clean = name.trim().slice(0, MAX_NAME);
  if (!keyOf(clean)) return { error: 'A name needs letters or digits.' };
  const found = findNode(g, clean);
  if (found) { if (type && found.type === 'thing') found.type = type; return found; }
  if (g.nodes.length >= MAX_NODES) return { error: `The graph is full (${MAX_NODES} things).` };
  const node: GraphNode = { id: `n${g.nodes.length + 1}-${keyOf(clean).replace(/ /g, '-').slice(0, 20)}`, name: clean, type: (type ?? 'thing').slice(0, 30), aliases: [], notes: '' };
  g.nodes.push(node);
  return node;
}

/** Adds facts (a copy of the graph is changed, so a bad batch leaves nothing half-added). A fact already known is not added twice. */
export function addFacts(graph: Graph, facts: Fact[]): { graph: Graph; added: number; known: number } | { error: string } {
  const g: Graph = { nodes: graph.nodes.map((n) => ({ ...n, aliases: [...n.aliases] })), edges: [...graph.edges] };
  let [added, known] = [0, 0];
  for (const f of facts) {
    const relation = String(f.relation ?? '').trim().toLowerCase().slice(0, 40);
    if (!relation) return { error: 'Every fact needs a relation, such as "works at" or "is part of".' };
    const a = ensureNode(g, String(f.subject ?? ''), f.subjectType);
    if ('error' in a) return a;
    const b = ensureNode(g, String(f.object ?? ''), f.objectType);
    if ('error' in b) return b;
    if (g.edges.some((e) => e.from === a.id && e.to === b.id && e.relation === relation)) { known++; continue; }
    if (g.edges.length >= MAX_EDGES) return { error: `The graph is full (${MAX_EDGES} facts).` };
    g.edges.push({ from: a.id, to: b.id, relation, source: f.source?.slice(0, 200) });
    added++;
  }
  return { graph: g, added, known };
}

export function describeNode(g: Graph, node: GraphNode): { name: string; type: string; aliases: string[]; notes: string; facts: string[] } {
  const name = (id: string): string => g.nodes.find((n) => n.id === id)?.name ?? id;
  const facts = g.edges.flatMap((e) => (e.from === node.id ? [`${node.name} ${e.relation} ${name(e.to)}`] : e.to === node.id ? [`${name(e.from)} ${e.relation} ${node.name}`] : []));
  return { name: node.name, type: node.type, aliases: node.aliases, notes: node.notes, facts: facts.slice(0, 40) };
}

/** Things whose name, alias, type or notes contain the words (best matches first). */
export function search(g: Graph, text: string, limit = 10): GraphNode[] {
  const words = keyOf(text).split(' ').filter(Boolean);
  if (!words.length) return [];
  const score = (n: GraphNode): number => {
    const names = [n.name, ...n.aliases].map(keyOf);
    const other = keyOf(`${n.type} ${n.notes}`);
    return words.reduce((t, w) => t + (names.some((x) => x === w) ? 4 : names.some((x) => x.includes(w)) ? 3 : other.includes(w) ? 1 : 0), 0);
  };
  return g.nodes.map((n) => ({ n, s: score(n) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.n);
}

/** Everything within `depth` steps of a thing (either direction), as facts. */
export function neighbors(g: Graph, node: GraphNode, depth = 1): string[] {
  const seen = new Set([node.id]);
  let frontier = [node.id];
  const out: string[] = [];
  const name = (id: string): string => g.nodes.find((n) => n.id === id)?.name ?? id;
  for (let d = 0; d < Math.min(depth, 3) && frontier.length; d++) {
    const next: string[] = [];
    for (const e of g.edges) {
      const [hit, other] = frontier.includes(e.from) ? [e.from, e.to] : frontier.includes(e.to) ? [e.to, e.from] : [null, ''];
      if (!hit) continue;
      out.push(`${name(e.from)} ${e.relation} ${name(e.to)}`);
      if (!seen.has(other)) { seen.add(other); next.push(other); }
    }
    frontier = next;
  }
  return [...new Set(out)].slice(0, 60);
}

/** The shortest chain of facts joining two things, or null when they are not connected. */
export function pathBetween(g: Graph, from: GraphNode, to: GraphNode): string[] | null {
  const came = new Map<string, { prev: string; edge: GraphEdge }>();
  const queue = [from.id];
  const seen = new Set(queue);
  for (let i = 0; i < queue.length && !seen.has(`done:${to.id}`); i++) {
    for (const e of g.edges) {
      const other = e.from === queue[i] ? e.to : e.to === queue[i] ? e.from : null;
      if (other && !seen.has(other)) { seen.add(other); came.set(other, { prev: queue[i], edge: e }); queue.push(other); }
    }
    if (came.has(to.id)) break;
  }
  if (from.id === to.id) return [];
  if (!came.has(to.id)) return null;
  const name = (id: string): string => g.nodes.find((n) => n.id === id)?.name ?? id;
  const steps: string[] = [];
  for (let at = to.id; at !== from.id; at = came.get(at)!.prev) { const e = came.get(at)!.edge; steps.unshift(`${name(e.from)} ${e.relation} ${name(e.to)}`); }
  return steps;
}

/** Folds one thing into another that is the same (its name becomes an alias, its facts move, doubled facts collapse). */
export function mergeNodes(graph: Graph, keep: string, drop: string): { graph: Graph } | { error: string } {
  const [a, b] = [findNode(graph, keep), findNode(graph, drop)];
  if (!a || !b) return { error: `I cannot find "${!a ? keep : drop}".` };
  if (a.id === b.id) return { error: 'Those are already the same thing.' };
  const nodes = graph.nodes.filter((n) => n.id !== b.id).map((n) => (n.id === a.id ? { ...n, aliases: [...new Set([...n.aliases, b.name, ...b.aliases])], notes: [n.notes, b.notes].filter(Boolean).join(' ') } : n));
  const seen = new Set<string>();
  const edges = graph.edges.map((e) => ({ ...e, from: e.from === b.id ? a.id : e.from, to: e.to === b.id ? a.id : e.to })).filter((e) => {
    const key = `${e.from}|${e.relation}|${e.to}`;
    if (e.from === e.to || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { graph: { nodes, edges } };
}

/** Pairs of things whose names probably mean the same (the same words in another order or with a small spelling difference). */
export function likelyDuplicates(g: Graph): Array<[string, string]> {
  const words = (n: GraphNode): string => keyOf(n.name).split(' ').sort().join(' ');
  const out: Array<[string, string]> = [];
  for (let i = 0; i < g.nodes.length && out.length < 20; i++) {
    for (let j = i + 1; j < g.nodes.length && out.length < 20; j++) {
      const [x, y] = [g.nodes[i], g.nodes[j]];
      if (words(x) === words(y) || (keyOf(x.name).length > 5 && editDistance(keyOf(x.name), keyOf(y.name)) <= 1)) out.push([x.name, y.name]);
    }
  }
  return out;
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let prev = Array.from({ length: b.length + 1 }, (_v, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row.push(Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = row;
  }
  return prev[b.length];
}

/** Removes a thing and every fact that mentions it. */
export function removeNode(graph: Graph, name: string): { graph: Graph } | { error: string } {
  const n = findNode(graph, name);
  return n ? { graph: { nodes: graph.nodes.filter((x) => x.id !== n.id), edges: graph.edges.filter((e) => e.from !== n.id && e.to !== n.id) } } : { error: `I cannot find "${name}".` };
}
