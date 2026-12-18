import { matchRoles, type JobPost } from '../../../src/jobs/matchRoles';
import { EMPTY_PREFERENCES } from '../../../src/jobs/jobPreferences';

const posts: JobPost[] = [
  { id: 'a', title: 'Nurse, night shift', place: 'onsite', location: 'Leeds', yearlyPay: 42000 },
  { id: 'b', title: 'Data analyst', place: 'remote', location: 'Anywhere', yearlyPay: 55000 },
  { id: 'c', title: 'Nurse, remote triage', place: 'remote', location: 'Anywhere' },
  { id: 'd', title: 'Nurse, Manchester', place: 'onsite', location: 'Manchester', yearlyPay: 30000 },
];

it('puts the best fit first and says why', () => {
  const p = { ...EMPTY_PREFERENCES, roles: 'nurse', places: ['remote' as const, 'onsite' as const], locations: 'Leeds', minimumPay: '35000' };
  const found = matchRoles(posts, p);
  expect(found.map((m) => m.post.id)).toEqual(['a', 'c']);
  expect(found[0].reasons).toEqual(expect.arrayContaining(['Matches a role you named', 'In Leeds']));
});

it('leaves out posts that break a hard limit, such as pay below the minimum or a way of working not wanted', () => {
  const p = { ...EMPTY_PREFERENCES, roles: 'nurse', places: ['remote' as const], minimumPay: '35000' };
  expect(matchRoles(posts, p).map((m) => m.post.id)).toEqual(['c']);
});

it('shows a concern when pay is not listed rather than hiding the post', () => {
  const p = { ...EMPTY_PREFERENCES, roles: 'nurse', places: ['remote' as const] };
  const [match] = matchRoles(posts, p);
  expect(match.post.id).toBe('c');
  expect(match.concerns).toEqual(['Pay is not listed']);
});
