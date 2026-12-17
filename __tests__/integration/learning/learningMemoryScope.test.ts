import { memoryKnowledgeDb } from '../../harness/memoryKnowledgeDb';
import { MemoryLedger } from '../../../src/learning/memoryLedger';
import { Playbook } from '../../../src/learning/playbook';
import { exportLedger, importLedger } from '../../../src/learning/knowledgePorting';

it('keeps project experience and playbook records isolated through export and import', () => {
  const source = memoryKnowledgeDb();
  const memory = new MemoryLedger(source);
  const playbook = new Playbook(source);
  for (const subjectId of ['project-a', 'project-b']) {
    memory.recordExperience({ subjectId, topic: 'reconciliation', attempt: `${subjectId} statement`, outcome: 'wrong', correction: `${subjectId} correction` });
    memory.saveProcedure({ subjectId, topic: 'reconciliation', method: `Verify each ${subjectId} amount against its source document.`, provenance: 'manager' });
    playbook.add({ subjectId, topic: 'reconciliation', kind: 'checklist', text: `Check the ${subjectId} opening and closing balances before finalizing.`, source: 'manager' });
  }

  const bundle = exportLedger(source, { scope: { claimIds: new Set(), subjectIds: new Set(['project-a']) } });
  expect(bundle).toHaveLength(3);
  expect(bundle.every((record) => 'subjectId' in record && record.subjectId === 'project-a')).toBe(true);

  const target = memoryKnowledgeDb();
  expect(importLedger(target, bundle)).toEqual({ added: 3, skipped: 0 });
  expect(new MemoryLedger(target).recentExperience('reconciliation', 10, 'project-a')).toHaveLength(1);
  expect(new MemoryLedger(target).recentExperience('reconciliation', 10, 'project-b')).toHaveLength(0);
  expect(new MemoryLedger(target).procedures('reconciliation', 10, 'project-a')).toHaveLength(1);
  expect(new Playbook(target).list('reconciliation', { subjectId: 'project-a' })).toHaveLength(1);
  expect(new Playbook(target).list('reconciliation', { subjectId: 'project-b' })).toHaveLength(0);
});
