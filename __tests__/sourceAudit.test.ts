import { sourceAudit } from '../src/study/sourceAudit';
test('reports absent and out-of-range citations, without declaring answers true', () => {
  expect(sourceAudit('answer [1]', 0)).toContain('No project evidence');
  expect(sourceAudit('answer', 2)).toContain('No numbered');
  expect(sourceAudit('answer [3]', 2)).toContain('Invalid source references: 3');
  expect(sourceAudit('This is a substantial paragraph with no citations.\n\nAnother paragraph with [1].', 2)).toContain('1 substantial');
  expect(sourceAudit('This is an answer with citation [1].', 1)).toContain('Factual support still needs review');
});
