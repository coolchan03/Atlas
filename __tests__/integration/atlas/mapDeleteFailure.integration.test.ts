/** Map deletion reports a file that stays on disk and leaves the current map unchanged, then retries cleanly. */
import { installNativeBoundary } from '../../harness/nativeBoundary';

function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  jest.doMock('../../../src/atlasTools/storage', () => ({ bigFilesBase: () => '/files', allBases: () => ['/files', '/sd'] }));
  const maps = require('../../../src/atlasMaps/maps');
  const RNFS = require('react-native-fs');
  return { maps, RNFS };
}

it('keeps the current map when unlink fails, then deletes it and clears the selection', async () => {
  const { maps, RNFS } = setup();
  const target = '/files/maps/state_test.map';
  await RNFS.mkdir('/files/maps');
  await RNFS.writeFile(target, 'map', 'utf8');
  maps.useMaps.getState().setCurrent(target);

  RNFS.unlink.mockRejectedValueOnce(new Error('read-only media'));
  await expect(maps.deleteMap(target)).rejects.toThrow(/read-only media/);
  expect(await RNFS.exists(target)).toBe(true);
  expect(maps.useMaps.getState().current).toBe(target);

  await maps.deleteMap(target);
  expect(await RNFS.exists(target)).toBe(false);
  expect(maps.useMaps.getState().current).toBeNull();
});

it('reports when unlink resolves but the file is still on the phone', async () => {
  const { maps, RNFS } = setup();
  const target = '/files/maps/state_other.map';
  await RNFS.mkdir('/files/maps');
  await RNFS.writeFile(target, 'map', 'utf8');
  maps.useMaps.getState().setCurrent(target);

  RNFS.unlink.mockResolvedValueOnce(undefined);
  await expect(maps.deleteMap(target)).rejects.toThrow(/still on this phone/);
  expect(maps.useMaps.getState().current).toBe(target);

  await maps.deleteMap(target);
  expect(await RNFS.exists(target)).toBe(false);
  expect(maps.useMaps.getState().current).toBeNull();
});
