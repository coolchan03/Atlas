/** An overnight plan with a trip language writes the words through the model once, and keeps them. Only the model is faked. */
import { installNativeBoundary } from '../harness/nativeBoundary';

const mockAskModel = jest.fn(async () => 'Here you go: ' + JSON.stringify([
  { en: 'Hello', t: 'Hola', emoji: '👋' },
  { en: 'Water', t: 'Agua', emoji: '💧' },
  { en: 'Water', t: 'Agua again', emoji: '💧' },
  { en: 'Bread', t: 'Pan', emoji: 'bread' },
]));
jest.mock('../../src/study/engine', () => ({ askModel: (...args: unknown[]) => (mockAskModel as (...a: unknown[]) => unknown)(...args), gatherSources: jest.fn(async () => []) }));

function load() {
  installNativeBoundary({ fs: true });
  return {
    overnight: require('../../src/overnight/overnight'),
    actions: require('../../src/overnight/actions'),
    vacation: require('../../src/vacation/store').useVacation,
  };
}

test('a trip language in the plan writes its words once and keeps them; a second plan does not call the model again', async () => {
  const { overnight, actions, vacation } = load();
  await vacation.persist.rehydrate();
  const steps = actions.planSteps({ briefing: false, courseIds: [], longRunIds: [], vacationLanguages: ['Spanish'] });

  await overnight.runOvernight(steps, actions.overnightActions);

  expect(overnight.useOvernight.getState().steps).toEqual([expect.objectContaining({ label: 'Trip words: Spanish', state: 'done', detail: '2 new words saved.' })]);
  expect(vacation.getState().packs.spanish.words.map((w: { en: string }) => w.en)).toEqual(['Hello', 'Water']);

  await overnight.runOvernight(steps, actions.overnightActions);
  expect(overnight.useOvernight.getState().steps[0].detail).toBe('Already saved.');
  expect(mockAskModel).toHaveBeenCalledTimes(1);
});
