import { buildFromVersion, buildFromTag, updateFromRelease, checkForUpdate } from '../../src/services/appUpdate';

jest.mock('../../src/utils/appVersion', () => ({ appVersionLabel: jest.fn(() => '0.0.147 (build 143)') }));

const ARM = ['arm64-v8a', 'armeabi-v7a'];
const apk = { name: 'Atlas-144.apk', browser_download_url: 'https://example.test/Atlas-144.apk', size: 258_000_000 };
const release = (over: object = {}) => ({ tag_name: 'atlas-144', name: 'Atlas build 144', draft: false, prerelease: false, body: 'notes', assets: [apk], ...over });

describe('knowing about a newer Atlas', () => {
  it('offers the APK built for this phone CPU, never another CPU build listed first', () => {
    const assets = [
      { name: 'Atlas-144-x86.apk', browser_download_url: 'https://e/x86.apk', size: 1 },
      { name: 'Atlas-144-x86_64.apk', browser_download_url: 'https://e/x86_64.apk', size: 1 },
      { name: 'Atlas-144-armeabi-v7a.apk', browser_download_url: 'https://e/v7.apk', size: 1 },
      { name: 'Atlas-144.apk', browser_download_url: 'https://e/arm64.apk', size: 1 },
    ];
    expect(updateFromRelease(release({ assets }), 143, ['arm64-v8a', 'armeabi-v7a'])?.apkUrl).toBe('https://e/arm64.apk');
    expect(updateFromRelease(release({ assets }), 143, ['x86_64', 'arm64-v8a'])?.apkUrl).toBe('https://e/x86_64.apk');
    expect(updateFromRelease(release({ assets }), 143, ['armeabi-v7a'])?.apkUrl).toBe('https://e/v7.apk');
    expect(updateFromRelease(release({ assets }), 143, ['riscv64'])).toBeNull();
    expect(updateFromRelease(release({ assets }), 143, [])).toBeNull();
  });
  it('recognizes the Atlantis release filename while retaining legacy Atlas compatibility', () => {
    const current = { name: 'Atlantis-145.apk', browser_download_url: 'https://e/atlantis.apk', size: 2 };
    expect(updateFromRelease(release({ tag_name: 'atlas-145', assets: [current] }), 144, ARM)?.apkUrl).toBe(current.browser_download_url);
    expect(updateFromRelease(release(), 143, ARM)?.apkUrl).toBe(apk.browser_download_url);
  });

  it('reads the build number from the version name and from a release tag', () => {
    expect(buildFromVersion('0.0.147 (build 143)')).toBe(143);
    expect(buildFromVersion('0.0.147')).toBeNull();
    expect(buildFromVersion(undefined)).toBeNull();
    expect(buildFromTag('atlas-144')).toBe(144);
    expect(buildFromTag('atlas-library')).toBeNull();
    expect(buildFromTag('v1.2.3')).toBeNull();
  });
  it('offers a release only when it is a higher build with an APK', () => {
    expect(updateFromRelease(release(), 143, ARM)).toMatchObject({ build: 144, apkUrl: apk.browser_download_url, size: apk.size });
    expect(updateFromRelease(release(), 144, ARM)).toBeNull(); // same build
    expect(updateFromRelease(release(), 150, ARM)).toBeNull(); // this build is newer
    expect(updateFromRelease(release({ assets: [] }), 143, ARM)).toBeNull();
    expect(updateFromRelease(release({ prerelease: true }), 143, ARM)).toBeNull();
    expect(updateFromRelease(release({ draft: true }), 143, ARM)).toBeNull();
    expect(updateFromRelease(release({ tag_name: 'atlas-library' }), 143, ARM)).toBeNull();
  });
  it('leaves the install blurb out of what is new', () => {
    expect(updateFromRelease(release({ body: 'Install this APK on your phone.\nFixed the briefing.' }), 143, ARM)?.notes).toBe('Fixed the briefing.');
  });
  it('says nothing when this build does not know its own number', () => {
    expect(updateFromRelease(release(), null, ARM)).toBeNull();
  });
  it('asks GitHub for the latest release and compares it with the installed build', async () => {
    const { NativeModules } = require('react-native');
    NativeModules.AtlasDevice = { supportedAbis: async () => ARM };
    const fetchMock = jest.fn(async () => ({ ok: true, status: 200, json: async () => release() }));
    (global as any).fetch = fetchMock;
    const r = await checkForUpdate();
    expect(String((fetchMock.mock.calls as any)[0][0])).toContain('/repos/coolchan03/Atlas/releases/latest');
    expect(r.current).toBe(143);
    expect(r.update?.build).toBe(144);
  });
  it('treats no published release as nothing to update, and a server error as an error', async () => {
    (global as any).fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
    expect((await checkForUpdate()).update).toBeNull();
    (global as any).fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    await expect(checkForUpdate()).rejects.toThrow('HTTP 500');
  });
});
