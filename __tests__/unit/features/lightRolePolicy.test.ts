import { canLightRoleDoFromPhone, phoneActions } from '../../../src/roles/lightRolePolicy';

describe('light role policy on a phone', () => {
  it('allows watching and steering a running role', () => {
    expect(canLightRoleDoFromPhone('viewStatus')).toEqual({ allowed: true });
    expect(canLightRoleDoFromPhone('pause')).toEqual({ allowed: true });
  });
  it('refuses starting roles, secrets, tools and file writes', () => {
    for (const a of ['startRole', 'readSecrets', 'runTools', 'writeFiles', 'editRoleSettings'] as const) {
      expect(canLightRoleDoFromPhone(a).allowed).toBe(false);
    }
  });
  it('lists only the phone actions', () => {
    expect(phoneActions()).not.toContain('runTools');
    expect(phoneActions()[0]).toBe('viewStatus');
  });
});
