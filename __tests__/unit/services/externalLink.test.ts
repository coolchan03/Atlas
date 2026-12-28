import { Linking } from 'react-native';
import { EXTERNAL_LINK_FAILED, EXTERNAL_LINK_INVALID, isPublicWebUrl, openExternalUrl } from '../../../src/services/externalLink';

describe('external links', () => {
  it('accepts only public http(s) web addresses', () => {
    expect(isPublicWebUrl('https://example.com/page')).toBe(true);
    expect(isPublicWebUrl('http://example.com')).toBe(true);
    expect(isPublicWebUrl('  https://example.com/a?b=1  ')).toBe(true);
    expect(isPublicWebUrl('javascript:alert(1)')).toBe(false);
    expect(isPublicWebUrl('file:///etc/passwd')).toBe(false);
    expect(isPublicWebUrl('intent://scan')).toBe(false);
    expect(isPublicWebUrl('not a url')).toBe(false);
    expect(isPublicWebUrl('')).toBe(false);
    expect(isPublicWebUrl(null)).toBe(false);
  });

  it('opens a public address through the given opener and reports success', async () => {
    const open = jest.fn(async () => true);
    await expect(openExternalUrl('https://example.com/a', { open })).resolves.toEqual({
      ok: true, url: 'https://example.com/a', copyable: true,
    });
    expect(open).toHaveBeenCalledWith('https://example.com/a');
  });

  it('uses the system browser by default', async () => {
    const spy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await expect(openExternalUrl('https://example.com')).resolves.toMatchObject({ ok: true });
    expect(spy).toHaveBeenCalledWith('https://example.com');
    spy.mockRestore();
  });

  it('returns a visible, copyable error when no browser handles the link', async () => {
    const open = jest.fn(async () => { throw new Error('No browser handler'); });
    await expect(openExternalUrl('https://example.com/a', { open })).resolves.toEqual({
      ok: false, url: 'https://example.com/a', error: EXTERNAL_LINK_FAILED, copyable: true,
    });
  });

  it('refuses a non-web address without calling the system opener', async () => {
    const open = jest.fn();
    await expect(openExternalUrl('javascript:alert(1)', { open })).resolves.toEqual({
      ok: false, url: 'javascript:alert(1)', error: EXTERNAL_LINK_INVALID, copyable: false,
    });
    expect(open).not.toHaveBeenCalled();
  });
});
