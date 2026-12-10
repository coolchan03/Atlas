import { createPairing, checkPairing, formatCode, normalizeCode, PAIRING_TTL_MS, PAIRING_MAX_FAILURES } from '../../../src/pairing/pairingCode';

describe('pairing code', () => {
  const pending = createPairing(() => 0.5, 1000);

  it('a correct code, typed loosely, passes inside the time limit', () => {
    const typed = formatCode(pending.code).toLowerCase().replace('-', ' ');
    expect(checkPairing(pending, typed, 2000).verdict).toEqual({ ok: true });
    expect(normalizeCode(' ab-cd ')).toBe('ABCD');
  });

  it('an expired code fails even when it is right', () => {
    expect(checkPairing(pending, pending.code, 1000 + PAIRING_TTL_MS).verdict).toEqual({ ok: false, reason: 'expired' });
  });

  it('locks after too many wrong tries, even with the right code', () => {
    let p = pending;
    for (let i = 0; i < PAIRING_MAX_FAILURES; i += 1) p = checkPairing(p, 'WRONG', 2000).pending;
    expect(checkPairing(p, pending.code, 2000).verdict).toEqual({ ok: false, reason: 'locked' });
  });
});
