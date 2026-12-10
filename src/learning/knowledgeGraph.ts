import { tokens } from './claimText';
import type { KnowledgeCard } from './knowledgeCards';

export interface KnowledgeLink { from: string; to: string; terms: string[] }
export interface KnowledgeGraph { nodes: KnowledgeCard[]; links: KnowledgeLink[]; omitted: number }

/** Shared terms are navigation hints, not asserted relationships, evidence or proof of agreement. */
export function buildKnowledgeGraph(cards: KnowledgeCard[], topic: string, limit = 60): KnowledgeGraph {
  const matching = cards.filter(c => (c.origin === 'claim' || c.origin === 'finding') && c.topic === topic);
  const count = Number.isFinite(limit) ? Math.max(1, Math.min(80, Math.floor(limit))) : 60;
  const nodes = matching.slice(0, count);
  const terms = nodes.map(c => new Set(tokens(c.text).filter(t => !/^\d+$/.test(t))));
  const candidates: KnowledgeLink[] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const shared = [...terms[i]].filter(t => terms[j].has(t)).sort();
      if (shared.length >= 2) candidates.push({ from: nodes[i].id, to: nodes[j].id, terms: shared.slice(0, 8) });
    }
  }
  candidates.sort((a, b) => b.terms.length - a.terms.length || a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  const degree = new Map<string, number>();
  const links: KnowledgeLink[] = [];
  for (const edge of candidates) {
    if ((degree.get(edge.from) ?? 0) >= 3 || (degree.get(edge.to) ?? 0) >= 3) continue;
    links.push(edge);
    for (const id of [edge.from, edge.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
    if (links.length === 100) break;
  }
  return { nodes, links, omitted: matching.length - nodes.length };
}
