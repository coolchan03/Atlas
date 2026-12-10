import { codeForLink, PAIRING_ALPHABET, PAIRING_LENGTH } from '../../../src/pairing/pairingCode';

describe('codeForLink', () => {
  const link = 'atlas://sync?abc123';

  it('gives both phones the same code for the same link', () => {
    expect(codeForLink(link)).toBe(codeForLink(link));
  });

  it('gives a different code when the link changes', () => {
    expect(codeForLink(link)).not.toBe(codeForLink('atlas://sync?abc124'));
  });

  it('uses only characters from the pairing alphabet, at the pairing length', () => {
    const code = codeForLink(link);
    expect(code).toHaveLength(PAIRING_LENGTH);
    for (const ch of code) {
      expect(PAIRING_ALPHABET).toContain(ch);
    }
  });
});
