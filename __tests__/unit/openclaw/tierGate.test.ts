// Guards the OpenClaw risk-tier rules. Pure logic; no mocks.
/* eslint-disable @typescript-eslint/no-require-imports */
const { TIERS, authorize } = require('../../../openclaw-plugin/atlas/src/tierGate.cjs');

describe('OpenClaw tier gate', () => {
  it('always allows read calls, with or without approval', () => {
    expect(authorize({ tier: TIERS.READ }).allowed).toBe(true);
    expect(authorize({ tier: TIERS.READ, approved: false }).allowed).toBe(true);
  });

  it('blocks write and device calls until the user approves that call', () => {
    for (const tier of [TIERS.WRITE, TIERS.DEVICE]) {
      const denied = authorize({ tier });
      expect(denied).toMatchObject({ allowed: false, needsApproval: true });
      expect(authorize({ tier, approved: true }).allowed).toBe(true);
    }
  });

  it('treats anything other than literal true as no approval', () => {
    expect(authorize({ tier: TIERS.WRITE, approved: 'yes' as unknown as boolean }).allowed).toBe(false);
    expect(authorize({ tier: TIERS.DEVICE, approved: 1 as unknown as boolean }).allowed).toBe(false);
  });

  it('always denies the system tier, even when approved', () => {
    expect(authorize({ tier: TIERS.SYSTEM, approved: true })).toMatchObject({
      allowed: false,
      needsApproval: false,
    });
  });

  it('denies unknown tiers', () => {
    expect(authorize({ tier: 'shell' }).allowed).toBe(false);
    expect(authorize().allowed).toBe(false);
  });
});
