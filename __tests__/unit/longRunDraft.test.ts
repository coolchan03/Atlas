import { useLongRunDraft } from '../../src/longrun/liveDraft';

it('bounds each transient draft and clears it without changing another run', () => {
  const store = useLongRunDraft.getState();
  store.setDraft('a', `${'x'.repeat(2000)  }last`);
  store.setDraft('b', 'other');
  expect(useLongRunDraft.getState().drafts.a).toHaveLength(1200);
  expect(useLongRunDraft.getState().drafts.a.endsWith('last')).toBe(true);
  store.clearDraft('a');
  expect(useLongRunDraft.getState().drafts.a).toBeUndefined();
  expect(useLongRunDraft.getState().drafts.b).toBe('other');
  store.clearDraft('b');
});
