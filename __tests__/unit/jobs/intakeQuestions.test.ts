import { nextIntakeQuestions } from '../../../src/jobs/intakeQuestions';
import { EMPTY_PREFERENCES } from '../../../src/jobs/jobPreferences';

it('asks for the roles first when nothing is known, then the rest in order', () => {
  const fields = nextIntakeQuestions(EMPTY_PREFERENCES, '').map((q) => q.field);
  expect(fields).toEqual(['roles', 'places', 'minimumPay', 'workStyle', 'avoid']);
});

it('asks where to work only when the person wants in-person work, and stops asking once answered', () => {
  const p = { ...EMPTY_PREFERENCES, roles: 'nurse', places: ['onsite' as const], minimumPay: '40000', workStyle: { people: 'social', thinking: 'ideas', pace: 'planned' } };
  expect(nextIntakeQuestions(p, 'x')).toEqual([{ field: 'locations', text: 'Which towns or cities can you reach for in-person work, and how far will you travel?' }]);
  expect(nextIntakeQuestions({ ...p, locations: 'Leeds' }, 'x')).toEqual([]);
});
