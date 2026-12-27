import { formatById } from '../../../src/roundtable/formats';
import { newSession, type Session } from '../../../src/roundtable/engine';
import { createRerunSession } from '../../../src/roundtable/rerun';

const original = (): Session => {
  const s = newSession(formatById('debate')!, {
    topic: 'Should cities ban cars?', rounds: 2, notes: 'Owner facts', pictures: true,
    roleModels: { pro: 'm-pro' }, requiredPoints: [{ id: 'p1', side: 'pro', text: 'Costs matter' }],
    answerLength: 'brief', research: true, roleThinking: { pro: 'high' },
  });
  return {
    ...s, id: 'original-1', status: 'done', cursor: s.steps.length, createdAt: 100,
    turns: [{ role: 'pro', name: 'Pro', text: 'A turn' }],
    researchSources: { pro: [{ title: 'Source', snippet: 'Text', query: 'q', retrievedAt: 5 }] },
    researchErrors: {},
  };
};

it('creates a new linked session with the same setup and keeps the original untouched', () => {
  const source = original();
  const snapshot = JSON.stringify(source);
  const fresh = createRerunSession(source, { id: 'rerun-1', now: 200 });
  expect(fresh.id).toBe('rerun-1');
  expect(fresh.sourceSessionId).toBe('original-1');
  expect(fresh.createdAt).toBe(200);
  expect(fresh.status).toBe('running');
  expect(fresh.cursor).toBe(0);
  expect(fresh.turns).toEqual([]);
  expect(fresh).toMatchObject({
    formatId: 'debate', topic: 'Should cities ban cars?', rounds: 2, notes: 'Owner facts', pictures: true,
    roleModels: { pro: 'm-pro' }, answerLength: 'brief', research: true, roleThinking: { pro: 'high' },
    requiredPoints: [{ id: 'p1', side: 'pro', text: 'Costs matter' }],
  });
  expect(fresh.steps).toEqual(source.steps);
  expect(fresh.researchSources).toEqual(source.researchSources);
  expect(fresh.researchSources).not.toBe(source.researchSources);
  expect(JSON.stringify(source)).toBe(snapshot);
});

it('refuses to rerun a format that no longer exists', () => {
  expect(() => createRerunSession({ ...original(), formatId: 'gone' })).toThrow(/no longer available/);
});
