import { MemoryLedger } from '../../../src/learning/memoryLedger';
import type { LearningKnowledgeDb } from '../../../src/learning/knowledgeDb';

it('queries actual recorded failures with a bounded limit and preserves corrections', () => {
  const sql = jest.fn(() => ({ rows: [{ id: 'a', topic: 'Tax', attempt: 'Mistake', outcome: 'wrong', correction: 'Fix', created_at: '2026-01-01' }] }));
  const ledger = new MemoryLedger({ sql } as unknown as LearningKnowledgeDb);
  expect(ledger.recentMistakes(500)).toEqual([{ id: 'a', topic: 'Tax', attempt: 'Mistake', outcome: 'wrong', correction: 'Fix', at: '2026-01-01' }]);
  expect(sql).toHaveBeenCalledWith(expect.stringContaining("outcome IN ('failed','wrong','disputed')"), ['__no-agent__', 200]);
  ledger.recentMistakes(NaN);
  expect(sql).toHaveBeenLastCalledWith(expect.any(String), ['__no-agent__', 100]);
});
