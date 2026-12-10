import { makeRoleProfile, roleAllowsTool, checkProfileLimit, ROLE_HARD_MAX } from '../../../src/roles/roleProfile';

const limits = { maxMinutes: 30, maxActions: 20, maxSpendCents: 500 };

describe('a role profile fails closed', () => {
  it('a valid profile keeps its limits and only its listed tools', () => {
    const made = makeRoleProfile({ id: 'bookkeeper', name: ' Bookkeeper ', limits, tools: ['read_file', 'read_file', 'calculator'] });
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.profile.name).toBe('Bookkeeper');
    expect(made.profile.tools).toEqual(['read_file', 'calculator']);
    expect(roleAllowsTool(made.profile, 'write_file')).toBe(false);
    expect(checkProfileLimit(made.profile, { minutes: 30, actions: 0, spendCents: 0, stopped: false })).toEqual({ ok: false, reason: 'time' });
  });

  it('refuses a missing limit, a limit above the hard maximum, or no tools', () => {
    expect(makeRoleProfile({ id: 'a', name: 'A', limits: { ...limits, maxMinutes: NaN }, tools: ['x'] }).ok).toBe(false);
    expect(makeRoleProfile({ id: 'a', name: 'A', limits: { ...limits, maxMinutes: ROLE_HARD_MAX.maxMinutes + 1 }, tools: ['x'] }).ok).toBe(false);
    expect(makeRoleProfile({ id: 'a', name: 'A', limits, tools: [] }).ok).toBe(false);
  });
});
