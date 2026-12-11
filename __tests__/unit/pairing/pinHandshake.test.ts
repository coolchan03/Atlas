import {
  createPin, failureText, HandshakeLog, isValidPin, normalizePin, proofFor, sameProof, stretchPin,
} from '../../../src/pairing/pinHandshake';

describe('PIN pairing handshake', () => {
  it('makes six digits and accepts the same PIN with spaces or dashes', () => {
    expect(createPin(() => 0)).toBe('000000');
    expect(createPin(() => 0.999)).toBe('999999');
    expect(isValidPin(createPin(() => 0.5))).toBe(true);
    expect(normalizePin('123 456')).toBe('123456');
    expect(normalizePin('123-456')).toBe('123456');
    expect(isValidPin('12345')).toBe(false);
  });

  it('gives both phones the same key when they share the PIN and the inviter id', () => {
    expect(stretchPin('481926', 'inviter-a')).toBe(stretchPin('481926', 'inviter-a'));
    expect(stretchPin('481926', 'inviter-a')).not.toBe(stretchPin('481927', 'inviter-a'));
    expect(stretchPin('481926', 'inviter-a')).not.toBe(stretchPin('481926', 'inviter-b'));
  });

  it('accepts matching proofs and rejects a proof made with another key', () => {
    const key = stretchPin('481926', 'inviter-a');
    const good = proofFor(key, 'joiner', ['n1', 'n2']);
    expect(sameProof(good, proofFor(key, 'joiner', ['n1', 'n2']))).toBe(true);
    expect(sameProof(good, proofFor(stretchPin('000000', 'inviter-a'), 'joiner', ['n1', 'n2']))).toBe(false);
    expect(sameProof(good, proofFor(key, 'inviter', ['n1', 'n2']))).toBe(false);
  });

  it('keeps the steps and reports the same failure text on both phones', () => {
    const inviter = new HandshakeLog('inviter', () => 1000);
    inviter.mark('start');
    inviter.fail('wrong-pin');
    const report = inviter.report();
    expect(report).toContain('inviter phone');
    expect(report).toContain('failed (wrong-pin)');
    expect(report).toContain(failureText('wrong-pin'));
  });

  it('reports a paired outcome after the saved step', () => {
    const joiner = new HandshakeLog('joiner', () => 2000);
    joiner.mark('start');
    joiner.mark('saved');
    expect(joiner.report().endsWith('Paired.')).toBe(true);
  });
});
