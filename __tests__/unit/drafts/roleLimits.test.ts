import { checkRoleLimit } from '../../../src/roles/roleLimits';

const limits = { maxMinutes: 30, maxActions: 10, maxSpendCents: 500 };
const fresh = { minutes: 0, actions: 0, spendCents: 0, stopped: false };

describe('role limits', () => {
  it('lets a role run while every limit is under its maximum', () => {
    expect(checkRoleLimit({ ...fresh, minutes: 29, actions: 9, spendCents: 499 }, limits)).toEqual({ ok: true });
  });

  it('stops at the first limit reached, and the stop button wins over everything', () => {
    expect(checkRoleLimit({ ...fresh, minutes: 30 }, limits)).toEqual({ ok: false, reason: 'time' });
    expect(checkRoleLimit({ ...fresh, actions: 10 }, limits)).toEqual({ ok: false, reason: 'actions' });
    expect(checkRoleLimit({ ...fresh, spendCents: 500 }, limits)).toEqual({ ok: false, reason: 'spend' });
    expect(checkRoleLimit({ ...fresh, minutes: 99, stopped: true }, limits)).toEqual({ ok: false, reason: 'stopped' });
  });

  it('fails closed when a limit is missing or not a number', () => {
    expect(checkRoleLimit(fresh, { ...limits, maxSpendCents: Number.NaN })).toEqual({ ok: false, reason: 'invalid-limits' });
    expect(checkRoleLimit(fresh, { ...limits, maxMinutes: -1 })).toEqual({ ok: false, reason: 'invalid-limits' });
  });
});
