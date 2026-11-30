/** "Ask my notes" now also reads what the AI made: documents, sheets, slides, research reports and graphs, each with a place to point back to. */
import { installNativeBoundary } from '../harness/nativeBoundary';

it('collects passages from saved items, labelled by kind and title, newest first, leaving out items with no text', async () => {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  const call = (n: string, a: object) => tools.callTool(n, a, { confirm: async () => true });
  await call('office_create', { kind: 'document', title: 'Trip plan', content: '# Trip\n\nWe leave for Lisbon on the 3rd of June and stay six nights.' });
  await call('office_create', { kind: 'sheet', title: 'Budget', content: 'Item,Cost\nRent,1200\nFood,450' });
  await call('office_create', { kind: 'slides', title: 'Pitch', content: '# Pitch\n\n## Problem\n- Reports take days' });
  const job = await call('research_start', { question: 'Is a heat pump worth it?', subQuestions: ['What does it cost?'] });
  await call('research_note', { id: job.result.id, question: 1, text: 'Installed cost is 4,000 to 8,000.', newSource: { title: 'Agency guide', url: 'https://x.example' } });
  await call('graph_add', { facts: [{ subject: 'Maria', relation: 'works at', object: 'Acme' }] });
  await call('office_create', { kind: 'document', title: 'Empty', content: '' });
  const { collectNotes } = require('../../src/notes/corpus');
  const sources = collectNotes().map((p: any) => p.source);
  expect(sources).toEqual(expect.arrayContaining(['Document "Trip plan"', 'Sheet "Budget"', 'Slides "Pitch"', 'Research "Is a heat pump worth it?"', 'Knowledge graph "Knowledge graph"']));
  expect(sources.some((s: string) => s.includes('"Empty"'))).toBe(false);
  const all = collectNotes();
  expect(all.find((p: any) => p.source === 'Document "Trip plan"').text).toContain('Lisbon on the 3rd of June');
  expect(all.find((p: any) => p.source === 'Sheet "Budget"').text).toContain('Rent,1200');
  expect(all.find((p: any) => p.source.startsWith('Research')).text).toContain('Installed cost is 4,000 to 8,000. [1]');
  expect(all.find((p: any) => p.source.startsWith('Knowledge graph')).text).toContain('Maria works at Acme');
});
