import { checkGithubWrite, MAX_UPLOAD_BYTES, utf8Bytes } from '../../../src/services/github/standingRules';

describe('standing rules for GitHub writes', () => {
  it('an upload within the cap is allowed, one over it is not', () => {
    expect(checkGithubWrite({ kind: 'create', bytes: MAX_UPLOAD_BYTES })).toEqual({ ok: true });
    expect(checkGithubWrite({ kind: 'create', bytes: MAX_UPLOAD_BYTES + 1 })).toEqual({ ok: false, reason: 'too-large' });
  });

  it('an overwrite needs confirmation, and a delete is never allowed', () => {
    expect(checkGithubWrite({ kind: 'overwrite', bytes: 10, confirmed: false })).toEqual({ ok: false, reason: 'needs-confirmation' });
    expect(checkGithubWrite({ kind: 'overwrite', bytes: 10, confirmed: true })).toEqual({ ok: true });
    expect(checkGithubWrite({ kind: 'delete' })).toEqual({ ok: false, reason: 'delete-not-allowed' });
  });

  it('counts the bytes of multi-byte text, not the characters', () => {
    expect(utf8Bytes('abc')).toBe(3);
    expect(utf8Bytes('é')).toBe(2);
    expect(utf8Bytes('€')).toBe(3);
    expect(utf8Bytes('😀')).toBe(4);
  });
});
