import {
  EMPTY_BUSINESS_PROFILE, getBusinessProfile, joinProfileList, missingProfileFields, profileGuidance,
  sanitizeBusinessProfile, splitProfileList, useBusinessProfiles,
} from '../../../src/business/businessProfile';

beforeEach(() => useBusinessProfiles.setState({ byProject: {} }));

describe('Business Profile store and prompt guidance', () => {
  it('returns an empty profile for a project with nothing saved', () => {
    expect(getBusinessProfile('missing')).toEqual(EMPTY_BUSINESS_PROFILE);
    expect(getBusinessProfile()).toEqual(EMPTY_BUSINESS_PROFILE);
    expect(missingProfileFields(EMPTY_BUSINESS_PROFILE)).toEqual(expect.arrayContaining(['Business name', 'Approved services', 'Ideal client segments', 'Brand voice', 'Platforms']));
  });

  it('saves, updates, sanitizes and clears a project profile', () => {
    useBusinessProfiles.getState().saveProfile('p1', {
      ...EMPTY_BUSINESS_PROFILE,
      businessName: '  Example Advisory  ',
      services: ['Tax planning', '  ', 'Bookkeeping'],
      idealClients: ['Local restaurants'],
      pricingBoundaries: 'Never quote a fee without a discovery call.',
      cannotClaim: 'No guaranteed tax savings.',
      brandVoice: 'Plain, practical, no hype.',
      platforms: ['LinkedIn', 'Email'],
      goals: ['10 discovery calls'],
      timezone: 'America/Chicago',
      leadSources: ['Public business directories'],
      contactRules: ['One polite follow-up after 5 days; no automated messages.'],
      approvalActions: ['Sending any outreach'],
    });
    const saved = getBusinessProfile('p1');
    expect(saved.businessName).toBe('Example Advisory');
    expect(saved.services).toEqual(['Tax planning', 'Bookkeeping']);
    expect(saved.cannotClaim).toBe('No guaranteed tax savings.');
    expect(getBusinessProfile('other')).toEqual(EMPTY_BUSINESS_PROFILE);

    useBusinessProfiles.getState().updateProfile('p1', { tone: 'Warm and direct' });
    expect(getBusinessProfile('p1').tone).toBe('Warm and direct');
    expect(getBusinessProfile('p1').businessName).toBe('Example Advisory');

    useBusinessProfiles.getState().clearProfile('p1');
    expect(getBusinessProfile('p1')).toEqual(EMPTY_BUSINESS_PROFILE);
  });

  it('splits and joins list fields without losing commas inside items', () => {
    expect(splitProfileList('Tax planning\nBookkeeping, Payroll\n\n')).toEqual(['Tax planning', 'Bookkeeping', 'Payroll']);
    expect(splitProfileList([' a ', '', 'b'])).toEqual(['a', 'b']);
    expect(joinProfileList(['a', 'b'])).toBe('a\nb');
    expect(sanitizeBusinessProfile({ services: [' one '], businessName: 42 as unknown as string }).services).toEqual(['one']);
    expect(sanitizeBusinessProfile(undefined).businessName).toBe('');
  });

  it('builds guidance only from saved facts and forbids invented claims', () => {
    const profile = sanitizeBusinessProfile({
      businessName: 'Example Advisory', serviceArea: 'Austin, Texas', services: ['Tax planning'],
      idealClients: ['Restaurants under 20 staff'], cannotClaim: 'No guaranteed refunds.',
      brandVoice: 'Plain English', platforms: ['LinkedIn'], goals: ['10 discovery calls'],
      timezone: 'America/Chicago', approvalActions: ['Sending outreach'],
    });
    const text = profileGuidance(profile);
    expect(text).toContain('BUSINESS PROFILE (saved source of truth for this Business project):');
    expect(text).toContain('- Business name: Example Advisory');
    expect(text).toContain('- Approved services: Tax planning');
    expect(text).toContain('- Claims not allowed (never make these): No guaranteed refunds.');
    expect(text).toContain('- Actions that require explicit approval: Sending outreach');
    expect(text).toContain('Never fabricate business history, client outcomes, pricing, credentials, statistics, testimonials, or service claims.');
    expect(text).toContain('Ask only for missing or conflicting information.');
    expect(text).toContain('Not saved yet (ask only if it matters for the task):');
    expect(text).not.toContain('http');
    const empty = profileGuidance(EMPTY_BUSINESS_PROFILE);
    expect(empty).not.toContain('- Business name:');
    expect(empty).toContain('Not saved yet');
  });
});
