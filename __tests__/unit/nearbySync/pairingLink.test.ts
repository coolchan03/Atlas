import { extractPairingLink } from '../../../src/services/nearbySync/pairingLink';

describe('extractPairingLink', () => {
  it('finds the link inside a sentence and removes a line break from the middle of it', () => {
    const text = 'Pair with me: atlas://sync?id=AbC123&key=xy\nz9-_ end of message';
    expect(extractPairingLink(text)).toBe('atlas://sync?id=AbC123&key=xyz9-_');
  });

  it('returns null when there is no invitation', () => {
    expect(extractPairingLink('just some text')).toBeNull();
    expect(extractPairingLink('')).toBeNull();
    expect(extractPairingLink(null)).toBeNull();
  });

  it('keeps a clean link as it is', () => {
    expect(extractPairingLink('atlas://sync?id=abc')).toBe('atlas://sync?id=abc');
  });
});
