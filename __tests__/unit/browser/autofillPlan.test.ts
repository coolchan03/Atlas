import { planAutofill } from '../../../src/services/browser/autofillPlan';
import type { PageElement } from '../../../src/services/browser/pageSnapshot';

const PROFILE = { name: 'Jordan Doe', email: 'jordan@example.com', phone: '', address: '', city: '', postcode: '' };
const field = (id: number, label: string, extra: Partial<PageElement> = {}): PageElement => ({ id, kind: 'field', label, ...extra });

it('fills each profile detail once, skips passwords and filled fields', () => {
  const steps = planAutofill([
    field(1, 'Full name'),
    field(2, 'Email'),
    field(3, 'Password', { inputType: 'password' }),
    field(4, 'Email', { value: 'old@example.com' }),
    field(5, 'Phone'),
  ], PROFILE);
  expect(steps.map((s) => [s.id, s.key])).toEqual([[1, 'name'], [2, 'email']]);
});

it('fills a cover letter field from a saved job, and leaves it out when the job has none', () => {
  const page = [field(1, 'Full name'), field(2, 'Cover letter'), field(3, 'Email')];
  const withLetter = planAutofill(page, PROFILE, { coverLetter: 'Dear hiring team, I keep the books.' });
  expect(withLetter.map((s) => [s.id, s.key])).toEqual([[1, 'name'], [2, 'coverLetter'], [3, 'email']]);
  expect(withLetter[1].value).toBe('Dear hiring team, I keep the books.');
  const without = planAutofill(page, PROFILE, { coverLetter: '   ' });
  expect(without.map((s) => s.key)).toEqual(['name', 'email']);
});
