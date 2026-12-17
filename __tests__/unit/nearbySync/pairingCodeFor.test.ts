/** The inviting device's own code and the scanning device's code for one invitation, whichever platform wrote the link. Pure. */
import { pairingCodeFor } from '../../../src/services/nearbySync/pairingLink';
import { codeForLink, formatCode } from '../../../src/pairing/pairingCode';

describe('pairingCodeFor', () => {
  const key = 'k'.repeat(43);
  // Android's Uri.Builder puts port before the addresses; Windows writes the addresses first.
  const android = `atlas://sync?id=phone12345&port=47839&ip=192.168.1.20&ip=10.0.0.4&key=${key}`;
  const windows = `atlas://sync?id=phone12345&ip=192.168.1.20&ip=10.0.0.4&port=47839&key=${key}`;

  it('gives the inviting phone the same code the other device shows for its link', () => {
    expect(pairingCodeFor(android)).toBe(pairingCodeFor(windows));
    // The invitation screen used the raw link, so an Android invitation showed a different code than its own pairing check.
    expect(formatCode(codeForLink(android))).not.toBe(pairingCodeFor(android));
  });

  it('is formatted as two groups of four', () => {
    expect(pairingCodeFor(windows)).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });
});
