import { applyAllowed, useSiteGrants } from '../../../src/services/browser/siteGrants';

describe('submitting applications without asking', () => {
  beforeEach(() => useSiteGrants.setState({ applySites: { 'jobs.example.com': 1 } }));
  it('covers submit and apply on an allowed site only', () => {
    expect(applyAllowed('jobs.example.com', 'Submit application', false)).toBe(true);
    expect(applyAllowed('jobs.example.com', 'Apply now', false)).toBe(true);
    expect(applyAllowed('other.example.com', 'Apply now', false)).toBe(false);
    expect(applyAllowed('jobs.example.com', 'Next', true)).toBe(false);
  });
  it('never covers paying, agreeing, signing, signing up or deleting', () => {
    for (const label of ['Pay $20 to apply', 'I agree to the terms', 'Accept and continue', 'Sign', 'Add signature', 'Sign up', 'Create account',
      'Register', 'Delete draft', 'Cancel application', 'Certify and submit', 'Book interview', 'Subscribe to alerts']) {
      expect(applyAllowed('jobs.example.com', label, false)).toBe(false);
    }
  });
});
