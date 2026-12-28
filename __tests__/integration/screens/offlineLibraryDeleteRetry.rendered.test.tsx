/** Offline library removal: keep the entry on unlink failure, retry, and separate Remove from library from Delete file (audit finding 25). */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: () => () => undefined }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: (cb: () => void) => { require('react').useEffect(cb, []); },
}));

const FILE = '/docs/zim/wikipedia.zim';

async function setup() {
  jest.resetModules();
  const boundary = installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const RN = require('react-native');
  const RNFS = require('react-native-fs');
  const lib = require('../../../src/atlasTools/offlineLibrary');
  boundary.fs!.seedFile(FILE, 1000);
  lib.useOfflineLibrary.setState({ files: [{ uri: FILE, title: 'Wikipedia', articles: 10, bytes: 1000, fulltext: true, enabled: true }] });
  const { OfflineLibraryScreen } = require('../../../src/screens/OfflineLibraryScreen');
  const view = rtl.render(React.createElement(OfflineLibraryScreen));
  return { view, rtl, RN, RNFS, lib };
}

function chooseAlertButton(RN: any, text: string) {
  return jest.spyOn(RN.Alert, 'alert').mockImplementation(((_title: string, _message: string, buttons?: Array<{ text?: string; onPress?: () => void }>) => {
    buttons?.find((b) => b.text === text)?.onPress?.();
  }) as any);
}

it('keeps the library entry when the file cannot be deleted, then deletes both on retry', async () => {
  const { view, rtl, RN, RNFS, lib } = await setup();
  const alert = chooseAlertButton(RN, 'Delete the file');
  (RNFS.unlink as jest.Mock).mockRejectedValueOnce(new Error('read-only media'));

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('offline-remove-Wikipedia')); });
  await rtl.waitFor(() => expect(view.getByTestId('offline-delete-error')).toBeTruthy());
  expect(view.getByTestId('offline-delete-error')).toHaveTextContent(/read-only media/);
  expect(view.getByTestId('offline-delete-error')).toHaveTextContent(/kept so you can retry/);
  expect(lib.useOfflineLibrary.getState().files).toHaveLength(1);
  expect(await RNFS.exists(FILE)).toBe(true);

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('offline-delete-retry')); });
  await rtl.waitFor(() => expect(lib.useOfflineLibrary.getState().files).toHaveLength(0));
  expect(await RNFS.exists(FILE)).toBe(false);
  expect(view.queryByTestId('offline-delete-error')).toBeNull();
  alert.mockRestore();
});

it('Remove from library keeps the file on disk and reports a failed entry removal', async () => {
  const { view, rtl, RN, RNFS, lib } = await setup();
  const alert = chooseAlertButton(RN, 'Remove from library');
  const realRemove = lib.removeLibraryFile;
  const removeSpy = jest.spyOn(lib, 'removeLibraryFile').mockRejectedValueOnce(new Error('index locked')).mockImplementation((uri: unknown) => realRemove(String(uri)));

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('offline-remove-Wikipedia')); });
  await rtl.waitFor(() => expect(view.getByTestId('offline-delete-error')).toBeTruthy());
  expect(view.getByTestId('offline-delete-error')).toHaveTextContent(/index locked/);
  expect(lib.useOfflineLibrary.getState().files).toHaveLength(1);
  expect(await RNFS.exists(FILE)).toBe(true);
  expect(RNFS.unlink).not.toHaveBeenCalled();

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('offline-delete-retry')); });
  await rtl.waitFor(() => expect(lib.useOfflineLibrary.getState().files).toHaveLength(0));
  expect(await RNFS.exists(FILE)).toBe(true); // still on the device, only the library entry is gone
  expect(removeSpy).toHaveBeenCalledTimes(2);
  alert.mockRestore();
});

it('removes the entry only after a successful file delete and retries a failed index update', async () => {
  const { view, rtl, RN, RNFS, lib } = await setup();
  const alert = chooseAlertButton(RN, 'Delete the file');
  const realRemove = lib.removeLibraryFile;
  jest.spyOn(lib, 'removeLibraryFile').mockRejectedValueOnce(new Error('index locked')).mockImplementation((uri: unknown) => realRemove(String(uri)));

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('offline-remove-Wikipedia')); });
  await rtl.waitFor(() => expect(view.getByTestId('offline-delete-error')).toBeTruthy());
  expect(view.getByTestId('offline-delete-error')).toHaveTextContent(/entry could not be removed/);
  expect(await RNFS.exists(FILE)).toBe(false);
  expect(lib.useOfflineLibrary.getState().files).toHaveLength(1);

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('offline-delete-retry')); });
  await rtl.waitFor(() => expect(lib.useOfflineLibrary.getState().files).toHaveLength(0));
  expect(RNFS.unlink).toHaveBeenCalledTimes(1); // retry only updates the index
  alert.mockRestore();
});
