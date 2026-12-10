import { archiveLookupUrl, decayAction, sourceVerdict } from '../../../src/services/sourceDecay';

describe('source decay check', () => {
  it('treats a page that is gone as a reason to look for an archived copy', () => {
    const v = sourceVerdict({ url: 'https://example.org/report', status: 404 });
    expect(v).toBe('gone');
    expect(decayAction(v)).toBe('find-archive');
    expect(archiveLookupUrl('https://example.org/report')).toBe('https://web.archive.org/web/2/https://example.org/report');
  });

  it('flags a redirect to another address as moved, but not a trailing slash', () => {
    expect(sourceVerdict({ url: 'https://a.org/x', status: 200, finalUrl: 'https://a.org/y' })).toBe('moved');
    expect(sourceVerdict({ url: 'https://a.org/x', status: 200, finalUrl: 'https://a.org/x/' })).toBe('ok');
  });

  it('does not flag a claim when the network failed, and refuses non-web links', () => {
    expect(sourceVerdict({ url: 'https://a.org/x', status: null })).toBe('unknown');
    expect(decayAction('unknown')).toBe('retry-later');
    expect(sourceVerdict({ url: 'ftp://example.org/file', status: 404 })).toBe('unknown');
    expect(archiveLookupUrl('file:///tmp/x')).toBeNull();
  });
});
