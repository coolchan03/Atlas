import { installNativeBoundary } from './harness/nativeBoundary';

type Tools = typeof import('../src/atlasTools/deviceTools');

const load = (): { tools: Tools; RNFS: any; Alert: any } => {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rn = require('react-native');
  const native: Record<string, jest.Mock> = {};
  for (const k of ['hasAllFilesAccess', 'requestAllFilesAccess', 'storageRoot', 'openFile']) native[k] = jest.fn();
  native.hasAllFilesAccess.mockResolvedValue(false);
  native.storageRoot.mockResolvedValue('/storage/emulated/0');
  rn.NativeModules.AtlasDevice = native;
  const RNFS = require('react-native-fs');
  RNFS.ExternalDirectoryPath = '/storage/emulated/0/Android/data/app/files';
  RNFS.DocumentDirectoryPath = RNFS.DocumentDirectoryPath || '/data/app/files';
  return { tools: require('../src/atlasTools/deviceTools'), RNFS, Alert: rn.Alert };
};

afterEach(() => { jest.restoreAllMocks(); });

describe('bug hunt: web page preview after a failed save', () => {
  it('does not open a preview when the page changed between the preview and the save', async () => {
    const { tools, RNFS, Alert } = load();
    const ws = await tools.workspaceDir();
    const page = `${ws}/Sites/race/index.html`;
    jest.spyOn(Alert, 'alert').mockImplementation(((_title: string, _message: string, buttons: any[]) => {
      void (async () => {
        await RNFS.mkdir(`${ws}/Sites/race`);
        await RNFS.writeFile(page, 'changed by another app', 'utf8');
        buttons.find((b: any) => b.text === 'Create')?.onPress();
      })();
    }) as never);
    const native = require('react-native').NativeModules.AtlasDevice;
    const res = await tools.createWebPage('Race', '<p>Hello</p>');
    expect(res).toMatch(/changed after the preview/);
    expect(res).not.toMatch(/preview was requested/);
    expect(native.openFile).not.toHaveBeenCalled();
  });
});
