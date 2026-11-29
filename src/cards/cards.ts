/**
 * Review cards for things that are not language words: what a saved document says, who promised what in a meeting, what is known about a
 * person or a place. Cards are made by code from the text itself (no AI needed, so it works offline and never invents an answer), and
 * scheduled with the same boxes the language course uses (a right answer moves a card up and it comes back later; a wrong one comes back now).
 */
import type { ActionItem } from '../atlasRecorder/actionItems';
import type { Graph } from '../graph/graph';
import { remember, type Memory } from '../language/review';

export type CardKind = 'document' | 'meeting' | 'graph' | 'own';
export interface Card { id: string; front: string; back: string; /** The deck it belongs to, such as `Document "Trip plan"`. */ deck: string; kind: CardKind; memory: Memory }
export interface NewCard { front: string; back: string }

const MAX_PER_DECK = 24;
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}...` : s);
const plain = (s: string): string => s.replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
const sentences = (s: string): string[] => s.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter((x) => x.length > 8);

/** Cards from a markdown document: one for each heading (what does it say?), and one for each "term: meaning" or "term - meaning" or "term is meaning" line. */
export function cardsFromDocument(markdown: string, title: string): NewCard[] {
  const cards: NewCard[] = [];
  const lines = markdown.split('\n');
  let heading: { text: string; body: string[] } | null = null;
  const flush = (): void => {
    if (!heading) return;
    const answer = sentences(plain(heading.body.join(' '))).slice(0, 2).join(' ');
    if (answer) cards.push({ front: `In "${title}": what does the part "${heading.text}" say?`, back: clip(answer, 320) });
    heading = null;
  };
  for (const raw of lines) {
    const h = /^#{1,6}\s+(.*\S)\s*$/.exec(raw);
    if (h) { flush(); heading = { text: plain(h[1]), body: [] }; continue; }
    const line = plain(raw.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ''));
    const def = /^([A-Z][\w' -]{1,40}?)\s*(?::|\s-\s|\sis\s|\smeans\s)\s*(.{8,200})$/.exec(line);
    if (def && !/^(The|A|An|This|That|It|We|You|They|He|She)\b/.test(def[1])) cards.push({ front: `In "${title}": what is ${def[1]}?`, back: clip(def[2], 240) });
    else heading?.body.push(line);
  }
  flush();
  return unique(cards).slice(0, MAX_PER_DECK);
}

/** One card per action item: who is responsible, and by when. */
export function cardsFromActionItems(items: Array<Pick<ActionItem, 'owner' | 'text' | 'due'>>, title: string): NewCard[] {
  const day = (t: number): string => new Date(t).toISOString().slice(0, 10);
  return unique(items.map((a) => ({ front: `${title}: who is responsible for "${clip(a.text, 140)}"${a.due ? ' and by when' : ''}?`, back: `${a.owner}${a.due ? `, by ${day(a.due)}` : ''}` }))).slice(0, MAX_PER_DECK);
}

/** One card for each fact in a knowledge graph ("Maria works at ?" -> "Acme"). */
export function cardsFromGraph(graph: Graph): NewCard[] {
  const name = (id: string): string => graph.nodes.find((n) => n.id === id)?.name ?? id;
  return unique(graph.edges.map((e) => ({ front: `${name(e.from)} ${e.relation} ...?`, back: name(e.to) }))).slice(0, MAX_PER_DECK);
}

function unique(cards: NewCard[]): NewCard[] {
  const seen = new Set<string>();
  return cards.filter((c) => { const k = c.front.toLowerCase(); if (seen.has(k) || !c.front || !c.back) return false; seen.add(k); return true; });
}

/** Cards to review now: due ones, weakest box first, then oldest due. */
export function dueCards(cards: Card[], now: number, n = 20): Card[] {
  return cards.filter((c) => c.memory.due <= now).sort((a, b) => a.memory.box - b.memory.box || a.memory.due - b.memory.due).slice(0, n);
}

/** The card after an answer. */
export const graded = (card: Card, right: boolean, now: number): Card => ({ ...card, memory: remember(card.memory, right, now) });

export const newMemory = (now: number): Memory => ({ box: 1, due: now });
