import { claimCard, mergeCards, approvedCards, findingCard } from '../../../src/learning/knowledgeCards';
import { buildKnowledgeGraph } from '../../../src/learning/knowledgeGraph';
import { reviewIsDue, reviewWindow } from '../../../src/learning/knowledgeFreshness';

const now = Date.parse('2026-12-01T00:00:00Z');
const make = (id: string, text: string, topic = 'Accounting') => claimCard({ id, text, topic, status: 'verified', evidenceCount: 1 })!;
it('marks old reviews due without changing historical source records', () => {
  const input = { id: 'a', text: 'Historical rule for 2019', status: 'verified', topic: 'Tax', evidenceCount: 1 };
  const stale = claimCard(input, { updatedAt: '2026-01-01', days: 90, now })!;
  expect(stale.status).toBe('needs_review');
  expect(stale.reviewDue).toBeTruthy();
  expect(input.status).toBe('verified');
  expect(approvedCards([stale])).toEqual([]);
  expect(claimCard(input, { days: 0 })?.status).toBe('verified');
  expect(reviewIsDue('2026-11-30', 30, now)).toBe(false);
  expect(reviewIsDue(undefined, 30, now)).toBe(true);
  expect(reviewWindow(7)).toBe(0);
});
it('does not launder evidence from a different record or merge truncated statements', () => {
  const verified = claimCard({ id: 'v', text: 'Same rule', topic: 'Tax', status: 'verified', evidenceCount: 0 })!;
  const candidate = claimCard({ id: 'c', text: 'Same rule', topic: 'Tax', status: 'candidate', evidenceCount: 1 })!;
  expect(approvedCards(mergeCards([verified, candidate]))).toEqual([]);
  expect(mergeCards([make('1', `${'common '.repeat(60)  }different A`), make('2', `${'common '.repeat(60)  }different B`)])).toHaveLength(2);
  const f = findingCard({ recordId: 'f', topicId: 't', question: 'Q', finding: 'Answer', status: 'approved', uncertainty: '', documentTitle: 'Book', evidence: [{sourceId:'s',sourceHash:'h',chunkId:'c'}] }, 'Tax')!;
  expect(f.hasEvidence).toBe(false);
});
it('links actual overlapping terms only within a subject and bounds the graph', () => {
  const nodes = [make('1', 'Lease liability measurement'), make('2', 'Lease liability discount rate'), make('3', 'Inventory costs'), make('4', 'Lease liability recognition', 'Other')];
  const graph = buildKnowledgeGraph(nodes, 'Accounting');
  expect(graph.nodes.map(n => n.id)).toEqual(['claim:1','claim:2','claim:3']);
  expect(graph.links).toEqual([{ from: 'claim:1', to: 'claim:2', terms: ['lease','liability'] }]);
  expect(buildKnowledgeGraph(nodes, 'Accounting', 1).omitted).toBe(2);
});
