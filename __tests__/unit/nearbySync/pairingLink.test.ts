import { canonicalPairingLink, extractPairingLink } from '../../../src/services/nearbySync/pairingLink';
import { nearbyAvailableFor } from '../../../src/services/nearbySync/availability';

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

  it('stops at the fixed-length invitation key before following prose', () => {
    const link = `atlas://sync?id=device1234&ip=192.168.1.20&port=47839&key=${'A'.repeat(43)}`;
    expect(extractPairingLink(`${link}\nThanks for helping`)).toBe(link);
  });

  it('canonicalizes Android repeated IP parameters to the same cross-platform confirmation code', () => {
    const android = `atlas://sync?id=device1234&port=47839&ip=192.168.1.20&ip=10.0.0.4&key=${'a'.repeat(43)}`;
    const windows = `atlas://sync?id=device1234&ip=192.168.1.20&ip=10.0.0.4&port=47839&key=${'a'.repeat(43)}`;
    expect(canonicalPairingLink(android)).toBe(canonicalPairingLink(windows));
  });

  it('keeps the inviting device name while still matching across parameter order', () => {
    const android = `atlas://sync?id=device1234&port=47839&ip=192.168.1.20&key=${'a'.repeat(43)}&name=Sam%27s%20phone`;
    const windows = `atlas://sync?id=device1234&ip=192.168.1.20&port=47839&key=${'a'.repeat(43)}&name=Sam%27s%20phone`;
    expect(canonicalPairingLink(android)).toBe(canonicalPairingLink(windows));
    const extracted = extractPairingLink(`Pair with me: ${android}`);
    expect(extracted).toBeTruthy();
    expect(new URL(extracted as string).searchParams.get('name')).toBe("Sam's phone");
  });
});

describe('cross-platform sync availability', () => {
  it('uses the desktop bridge on Windows, native transport on Android, and neither on a plain browser', () => {
    expect(nearbyAvailableFor('web', false, true)).toBe(true);
    expect(nearbyAvailableFor('android', true, false)).toBe(true);
    expect(nearbyAvailableFor('android', false, true)).toBe(false);
    expect(nearbyAvailableFor('web', false, false)).toBe(false);
    expect(nearbyAvailableFor('web', true, false)).toBe(false);
    expect(nearbyAvailableFor('ios', true, true)).toBe(false);
  });
});
