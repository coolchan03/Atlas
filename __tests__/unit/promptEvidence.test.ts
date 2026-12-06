import { sourcesFromChunks, passageForSource } from '../../src/services/rag/turnSources';
import { promptPassage } from '../../src/services/rag/promptPassages';

it('checks the actual prompt excerpt without persisting the full text', () => {
  const overlap = 'This shared sentence is more than thirty characters long. ';
  const chunks = [
    { doc_id: 1, name: 'Terms', position: 0, content: `Opening. ${  overlap}` },
    { doc_id: 1, name: 'Terms', position: 1, content: `${overlap  }<b>Payment is due in 30 days.</b> ${  'Additional details. '.repeat(20)}` },
  ];
  const sources = sourcesFromChunks(chunks);
  expect(passageForSource(sources[1])).toBe(promptPassage(chunks, chunks[1]));
  expect(passageForSource(sources[1])).not.toContain(overlap);
  expect(passageForSource(sources[1])).not.toContain('<b>');
  expect(JSON.stringify(sources[1])).not.toContain('passage');
  expect(sources[1].quote.length).toBeLessThanOrEqual(200);
});
