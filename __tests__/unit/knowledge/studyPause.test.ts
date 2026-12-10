import { pauseStudy, studyShouldStop } from '../../../src/knowledge/controller';
import { useIndexControl } from '../../../src/services/rag/indexControl';

// Order matters: the study's own stop flag lives for the whole module, so the shared-pause case runs first, from a clear state.
test('pressing the shared Pause stops the study too, and resuming it lets the study go on', () => {
  useIndexControl.getState().pause();
  expect(studyShouldStop()).toBe(true);
  useIndexControl.getState().resume();
  expect(studyShouldStop()).toBe(false);
});

test('pressing the study Pause also pauses indexing, and the study stops at its next safe point', () => {
  pauseStudy();
  expect(useIndexControl.getState().paused).toBe(true);
  expect(studyShouldStop()).toBe(true);
});
