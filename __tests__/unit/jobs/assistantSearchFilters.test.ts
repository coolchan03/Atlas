import {
  EXAMPLE_SEARCH_REQUEST, describeSavedSearch, editSavedSearch, makeExampleSearch, parseSearchRequest,
  unknownFilterDetails, validateSavedSearch,
} from '../../../src/jobs/assistant/searchFilters';

describe('saved job search filters', () => {
  it('parses the supplied Jordan request into editable fields', () => {
    const filters = parseSearchRequest(EXAMPLE_SEARCH_REQUEST, { now: 1700000000000, id: 'jordan' });
    expect(filters.id).toBe('jordan');
    expect(filters.rawRequest).toBe(EXAMPLE_SEARCH_REQUEST);
    expect(filters.titles).toEqual(['Staff Accountant', 'Internal Auditor', 'Financial Reporting Accountant', 'Financial Analyst']);
    expect(filters.responsibilities).toEqual(['statements', 'controls', 'audit findings', 'reconciliations']);
    expect(filters.locations).toEqual(['Denver, CO', 'Boulder, CO']);
    expect(filters.remoteStates).toEqual(['CO']);
    expect(filters.workArrangements).toEqual(['remote', 'hybrid']);
    expect(filters.hybridLocations).toEqual(['Chicago, IL']);
    expect(filters.employerSizes).toEqual(['small']);
    expect(filters.preferDirectEmployers).toBe(true);
    expect(filters.dealBreakers).toEqual([]);
    expect(filters.preferences).toEqual(expect.arrayContaining([
      'titles', 'responsibilities', 'locations', 'remoteStates', 'workArrangements', 'hybridLocations', 'employerSizes', 'directEmployers',
    ]));
    expect(filters.preferences).not.toContain('hybridLocations2');
    expect(validateSavedSearch(filters)).toEqual([]);
  });

  it('makes the supplied Jordan example with the same editable fields', () => {
    const jordan = makeExampleSearch(42);
    expect(jordan.id).toBe('example-accounting');
    expect(jordan.titles).toHaveLength(4);
    expect(jordan.locations).toEqual(['Denver, CO', 'Boulder, CO']);
    expect(jordan.hybridLocations).toEqual(['Chicago, IL']);
    expect(jordan.remoteStates).toEqual(['CO']);
    expect(jordan.employerSizes).toEqual(['small']);
    expect(jordan.dealBreakers).toEqual([]);
    expect(jordan.updatedAt).toBe(42);
    expect(validateSavedSearch(jordan)).toEqual([]);
  });

  it('separates hard deal breakers from soft preferences', () => {
    const filters = parseSearchRequest(
      'Must pay at least $95,000. Exclude staffing agencies. Jobs posted within 14 days. '
      + 'Senior-level roles in the healthcare industry, within 25 miles of Dallas, Illinois. '
      + 'Must be remote in Illinois or on-site in Austin, Illinois.',
      { now: 100, id: 'hard' },
    );
    expect(filters.minimumPay).toBe(95000);
    expect(filters.payCurrency).toBe('USD');
    expect(filters.exclusions).toEqual(['staffing agencies']);
    expect(filters.postingAgeDays).toBe(14);
    expect(filters.seniority).toEqual(['senior']);
    expect(filters.industries).toEqual(['healthcare']);
    expect(filters.commutingDistanceMiles).toBe(25);
    expect(filters.commutingLocations).toEqual(['Dallas']);
    expect(filters.locations).toEqual(expect.arrayContaining(['Dallas, IL', 'Austin, IL']));
    expect(filters.remoteStates).toEqual(['IL']);
    expect(filters.workArrangements).toEqual(['remote', 'onsite']);
    expect(filters.dealBreakers).toEqual(expect.arrayContaining(['minimumPay', 'exclusions', 'remoteStates', 'workArrangements', 'locations']));
    expect(filters.dealBreakers).not.toContain('seniority');
    expect(filters.preferences).toEqual(expect.arrayContaining(['postingAge', 'seniority', 'industries', 'commutingDistance']));
    for (const field of filters.dealBreakers) expect(filters.preferences).not.toContain(field);
  });

  it('does not treat a distance limit as an exclusion', () => {
    const filters = parseSearchRequest('No more than 20 miles from home. Avoid call centers.', { now: 1, id: 'x' });
    expect(filters.exclusions).toEqual(['call centers']);
    expect(filters.commutingDistanceMiles).toBe(20);
  });

  it('keeps unknown salary and location limits visible', () => {
    const vague = parseSearchRequest('Include Staff Accountant.', { now: 1, id: 'vague' });
    expect(validateSavedSearch(vague)).toEqual([]);
    const unknowns = unknownFilterDetails(vague);
    expect(unknowns.map((item) => item.field)).toEqual(expect.arrayContaining(['minimumPay', 'locations', 'postingAge']));
    const remote = parseSearchRequest('Include Auditor. Remote roles.', { now: 1, id: 'remote' });
    expect(unknownFilterDetails(remote).map((item) => item.field)).toContain('remoteStates');
    const described = describeSavedSearch(remote);
    expect(described.soft.join(' ')).toContain('Job titles: Auditor');
    expect(described.unknown.length).toBeGreaterThan(0);
  });

  it('validates and edits filters while keeping hard and soft limits disjoint', () => {
    const base = makeExampleSearch(10);
    expect(validateSavedSearch({ ...base, titles: [], responsibilities: [] })).toContain('Add at least one job title or responsibility.');
    expect(validateSavedSearch({ ...base, dealBreakers: ['titles'], preferences: ['titles'] }).join(' ')).toContain('cannot be both');
    expect(validateSavedSearch({ ...base, minimumPay: -5 }).join(' ')).toContain('Minimum pay');
    expect(validateSavedSearch({ ...base, commutingDistanceMiles: 999 }).join(' ')).toContain('Commuting distance');

    const edited = editSavedSearch(base, { titles: ['Staff Accountant'], minimumPay: 75000, dealBreakers: ['minimumPay'], preferences: ['minimumPay', 'titles'] }, 500);
    expect(edited.titles).toEqual(['Staff Accountant']);
    expect(edited.minimumPay).toBe(75000);
    expect(edited.dealBreakers).toEqual(['minimumPay']);
    expect(edited.preferences).not.toContain('minimumPay');
    expect(edited.updatedAt).toBe(500);
    expect(base.titles[0]).toBe('Staff Accountant');
    expect(validateSavedSearch(edited)).toEqual([]);
  });

  it('turns a request with no fields into an empty editable search without throwing', () => {
    const filters = parseSearchRequest('', { now: 7, id: 'empty' });
    expect(filters.titles).toEqual([]);
    expect(filters.preferences).toEqual([]);
    expect(validateSavedSearch(filters)).toContain('Add at least one job title or responsibility.');
  });
});
