/**
 * The AI's tools for the personal knowledge graph: remember facts, ask what is known about something, how two things connect, and tidy up
 * duplicates. The graph is saved in the common artifact store (one per name, "Knowledge graph" by default).
 */
import { useArtifacts, type Artifact } from '../artifacts/store';
import type { ToolSpec } from '../aitools/types';
import { addFacts, describeNode, emptyGraph, findNode, likelyDuplicates, mergeNodes, neighbors, pathBetween, removeNode, search, type Fact, type Graph } from './graph';

const DEFAULT_NAME = 'Knowledge graph';
const nameOf = (a: Record<string, any>): string => String(a.graph ?? DEFAULT_NAME).trim() || DEFAULT_NAME;

function load(name: string): { art?: Artifact; graph: Graph } {
  const art = useArtifacts.getState().find({ kind: 'graph', text: name }).find((x) => x.title.toLowerCase() === name.toLowerCase());
  return { art, graph: art ? (JSON.parse(art.data) as Graph) : emptyGraph() };
}

function save(held: { name: string; art?: Artifact }, graph: Graph, note: string): void {
  const { name, art } = held;
  const data = JSON.stringify(graph);
  if (art) useArtifacts.getState().update(art.id, { data, note }); else useArtifacts.getState().create({ kind: 'graph', title: name, data });
}

const fail = (message: string): never => { throw new Error(message); };

const QUERY: Record<string, (g: Graph, a: Record<string, any>) => unknown> = {
  find: (g, a) => search(g, String(a.text ?? ''), 10).map((n) => describeNode(g, n)),
  about: (g, a) => { const n = findNode(g, String(a.name ?? '')); return n ? describeNode(g, n) : fail(`Nothing is known as "${a.name}". Try operation find.`); },
  around: (g, a) => { const n = findNode(g, String(a.name ?? '')); return n ? { name: n.name, facts: neighbors(g, n, Number(a.depth) || 1) } : fail(`Nothing is known as "${a.name}".`); },
  path: (g, a) => {
    const [x, y] = [findNode(g, String(a.name ?? '')), findNode(g, String(a.other ?? ''))];
    if (!x || !y) return fail(`Nothing is known as "${!x ? a.name : a.other}".`);
    const steps = pathBetween(g, x, y);
    return steps ? { connected: true, steps } : { connected: false };
  },
  stats: (g) => ({ things: g.nodes.length, facts: g.edges.length, types: Object.fromEntries([...new Set(g.nodes.map((n) => n.type))].map((t) => [t, g.nodes.filter((n) => n.type === t).length])), possibleDuplicates: likelyDuplicates(g) }),
};

const EDITS: Record<string, (g: Graph, a: Record<string, any>) => { graph: Graph } | { error: string }> = {
  merge: (g, a) => mergeNodes(g, String(a.name ?? ''), String(a.other ?? '')),
  remove: (g, a) => removeNode(g, String(a.name ?? '')),
  note: (g, a) => {
    const n = findNode(g, String(a.name ?? ''));
    if (!n) return { error: `Nothing is known as "${a.name}".` };
    return { graph: { ...g, nodes: g.nodes.map((x) => (x.id === n.id ? { ...x, notes: String(a.text ?? '').slice(0, 500), aliases: a.alias ? [...new Set([...x.aliases, String(a.alias)])] : x.aliases } : x)) } };
  },
};

export const GRAPH_TOOLS: ToolSpec[] = [
  { name: 'graph_add', description: 'Remember facts in the personal knowledge graph: each is subject, relation, object (for example Maria, works at, Acme). Names that differ only in case or punctuation are the same thing. Facts already known are not added twice.', tags: ['remember', 'knowledge graph', 'facts', 'relationships', 'people', 'who knows', 'connections', 'save fact', 'memory', 'note'],
    input: { facts: { type: 'array', description: 'List of {subject, relation, object, subjectType?, objectType?, source?}', required: true, items: { type: 'object', properties: { subject: { type: 'string', required: true }, relation: { type: 'string', required: true }, object: { type: 'string', required: true }, subjectType: { type: 'string' }, objectType: { type: 'string' }, source: { type: 'string' } } } }, graph: { type: 'string', description: 'Which graph (default "Knowledge graph")' } },
    output: 'How many facts were added and how many were already known.', permissions: ['compute'],
    run: (a) => {
      const { art, graph } = load(nameOf(a));
      const r = addFacts(graph, (a.facts as Fact[]).slice(0, 200));
      if ('error' in r) throw new Error(r.error);
      save({ name: nameOf(a), art }, r.graph, `added ${r.added}`);
      return { added: r.added, alreadyKnown: r.known, things: r.graph.nodes.length, facts: r.graph.edges.length };
    } },
  { name: 'graph_query', description: 'Ask the knowledge graph: find things by words, everything about one thing, what surrounds it, the chain connecting two things, or counts and possible duplicates.', tags: ['knowledge graph', 'who is', 'what do I know', 'connection', 'related', 'how are connected', 'find', 'people', 'relationships', 'recall'],
    input: { operation: { type: 'string', description: 'What to ask', required: true, enum: Object.keys(QUERY) }, text: { type: 'string', description: 'Words to look for (find)' }, name: { type: 'string', description: 'A thing (about, around, path)' }, other: { type: 'string', description: 'A second thing (path)' }, depth: { type: 'integer', description: 'How many steps out (around)', min: 1, max: 3 }, graph: { type: 'string', description: 'Which graph' } },
    output: 'Matching things with their facts, a list of facts, or the connecting chain.', permissions: ['compute'],
    run: (a) => { const fn = QUERY[a.operation]; if (!fn) throw new Error(`Choose one of: ${Object.keys(QUERY).join(', ')}.`); return fn(load(nameOf(a)).graph, a); } },
  { name: 'graph_edit', description: 'Tidy the knowledge graph: merge two entries that are the same thing (name = the one to keep), remove a thing and its facts, or set a thing\'s note and alias.', tags: ['merge', 'duplicate', 'remove', 'knowledge graph', 'alias', 'correct', 'fix'],
    input: { operation: { type: 'string', description: 'What to do', required: true, enum: Object.keys(EDITS) }, name: { type: 'string', description: 'The thing (the one to keep, for merge)', required: true }, other: { type: 'string', description: 'The duplicate to fold in (merge)' }, text: { type: 'string', description: 'Note text (note)' }, alias: { type: 'string', description: 'Another name for it (note)' }, graph: { type: 'string', description: 'Which graph' } },
    output: 'The graph size after the change.', permissions: ['compute'], confirm: true,
    run: (a) => {
      const fn = EDITS[a.operation];
      if (!fn) throw new Error(`Choose one of: ${Object.keys(EDITS).join(', ')}.`);
      const { art, graph } = load(nameOf(a));
      const r = fn(graph, a);
      if ('error' in r) throw new Error(r.error);
      save({ name: nameOf(a), art }, r.graph, String(a.operation));
      return { things: r.graph.nodes.length, facts: r.graph.edges.length };
    } },
];
