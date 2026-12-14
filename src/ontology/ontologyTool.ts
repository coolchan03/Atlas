/**
 * The ontology tool: the model adds people, projects, places and organisations it hears about in any chat, links them with a
 * named relation, and looks them up later, so what one chat learns is there in the next. Only the person's own notes change.
 */
import type { ToolDefinition } from '../services/tools/types';
import { addThing, describeThing, kindOf, linkThings, listThings, removeThing, THING_KINDS, type Graph } from './graph';

export const ONTOLOGY_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'ontology', name: 'ontology', displayName: 'People, projects and places', icon: 'share-2',
    description: 'Keep a map of the people, projects, places and organisations that come up across chats, and how they connect. '
      + 'add: note a thing (name, kind, note). link: connect two things with a relation such as "works on" or "lives in". '
      + 'about: everything known about one thing. list: all things, or one kind. remove: forget a thing, or one link when relation and to are given. '
      + 'Use it when the person names someone or something they will likely mention again, and look things up before asking them.',
    parameters: {
      action: { type: 'string', description: 'add, link, about, list or remove', enum: ['add', 'link', 'about', 'list', 'remove'], required: true },
      name: { type: 'string', description: 'The thing: for link, the one the relation starts from' },
      kind: { type: 'string', description: 'person, project, place, organisation or thing', enum: THING_KINDS },
      note: { type: 'string', description: 'A short note about the thing (for add)' },
      relation: { type: 'string', description: 'For link or remove: how name relates to the other thing, like "works on"' },
      to: { type: 'string', description: 'For link or remove: the other thing' },
    },
  },
];

const text = (v: unknown): string => String(v ?? '').trim();

/** Runs one action against a graph and returns the new graph and the reply. Pure, so it is tested without the store. */
export function ontologyAction(g: Graph, args: Record<string, unknown>): { graph: Graph; reply: string } {
  const action = text(args.action);
  const name = text(args.name);
  try {
    if (action === 'list') return { graph: g, reply: listThings(g, args.kind ? kindOf(args.kind) : undefined) };
    if (!name) return { graph: g, reply: `Give the name of the thing for ${action || 'this action'}.` };
    if (action === 'about') return { graph: g, reply: describeThing(g, name) };
    if (action === 'add') {
      const graph = addThing(g, { name, kind: args.kind ? kindOf(args.kind) : undefined, note: text(args.note) || undefined });
      return { graph, reply: `Noted. ${describeThing(graph, name)}` };
    }
    if (action === 'link') {
      const graph = linkThings(g, { from: name, relation: text(args.relation), to: text(args.to) });
      return { graph, reply: `Linked. ${describeThing(graph, name)}` };
    }
    if (action === 'remove') {
      const link = text(args.relation) && text(args.to) ? { relation: text(args.relation), to: text(args.to) } : undefined;
      return { graph: removeThing(g, name, link), reply: link ? `Removed the link "${name} ${link.relation} ${link.to}".` : `Forgot ${name} and its links.` };
    }
    return { graph: g, reply: 'Use add, link, about, list or remove.' };
  } catch (error) {
    return { graph: g, reply: error instanceof Error ? error.message : String(error) };
  }
}

export function runOntologyTool(args: Record<string, unknown>): string {
  const { useOntology } = require('./ontologyStore') as typeof import('./ontologyStore');
  const state = useOntology.getState();
  const { graph, reply } = ontologyAction({ things: state.things, links: state.links }, args);
  if (graph.things !== state.things || graph.links !== state.links) state.apply(() => graph);
  return reply;
}
