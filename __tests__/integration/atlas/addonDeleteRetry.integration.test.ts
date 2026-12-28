/** Add-on delete keeps the offline library entry until the file is really gone, and retries cleanly. */
import { installNativeBoundary } from '../../harness/nativeBoundary';

const ADDON = { id: 'wikem', name: 'WikEM', what: 'Emergency reference', dir: 'other', prefix: 'wikem_en_all_maxi_', approx: '40 MB' };

function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  jest.doMock('../../../src/atlasTools/storage', () => ({ bigFilesBase: () => '/files', allBases: () => ['/files'] }));
  const addons = require('../../../src/atlasTools/addons');
  const lib = require('../../../src/atlasTools/offlineLibrary');
  const RNFS = require('react-native-fs');
  const target = `${addons.addonDir()}/wikem_en_all_maxi_2025-01.zim`;
  return { addons, lib, RNFS, target };
}

it('keeps the library entry when unlink fails, then deletes the file and entry on retry', async () => {
  const { addons, lib, RNFS, target } = setup();
  await RNFS.mkdir(addons.addonDir());
  await RNFS.writeFile(target, 'zim', 'utf8');
  lib.useOfflineLibrary.setState({ files: [{ uri: target, title: 'WikEM', articles: 10, bytes: 3, fulltext: true, enabled: true }] });

  RNFS.unlink.mockRejectedValueOnce(new Error('read-only media'));
  await expect(addons.deleteAddon(ADDON)).rejects.toThrow(/read-only media/);
  expect(lib.useOfflineLibrary.getState().files).toHaveLength(1);
  expect(await RNFS.exists(target)).toBe(true);

  await addons.deleteAddon(ADDON);
  expect(await RNFS.exists(target)).toBe(false);
  expect(lib.useOfflineLibrary.getState().files).toHaveLength(0);
});

it('keeps the library entry when unlink resolves but the file is still there', async () => {
  const { addons, lib, RNFS, target } = setup();
  await RNFS.mkdir(addons.addonDir());
  await RNFS.writeFile(target, 'zim', 'utf8');
  lib.useOfflineLibrary.setState({ files: [{ uri: target, title: 'WikEM', articles: 10, bytes: 3, fulltext: true, enabled: true }] });

  RNFS.unlink.mockResolvedValueOnce(undefined); // says it worked, but the file did not go away
  await expect(addons.deleteAddon(ADDON)).rejects.toThrow(/still on this device/);
  expect(lib.useOfflineLibrary.getState().files).toHaveLength(1);

  await addons.deleteAddon(ADDON);
  expect(await RNFS.exists(target)).toBe(false);
  expect(lib.useOfflineLibrary.getState().files).toHaveLength(0);
});
