/**
 * Made files are kept in one place. A phone that had already let Atlantis use Documents/Atlas keeps doing so, the
 * person can move everything inside the app, and nothing is lost on the way. Fakes the file system and the permission.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

it('moves every made file to the chosen place and keeps both when two files share a name', async () => {
  const boundary = installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert, NativeModules, PermissionsAndroid } = require('react-native');
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  const granted = { on: true };
  NativeModules.AtlasDevice = { ...NativeModules.AtlasDevice, hasAllFilesAccess: async () => granted.on, requestAllFilesAccess: async () => undefined, storageRoot: async () => '/sd' };
  const RNFS = require('react-native-fs');
  const app = `${RNFS.ExternalDirectoryPath}/Workspace`;
  await RNFS.mkdir('/sd/Documents/Atlas/Sites');
  await RNFS.writeFile('/sd/Documents/Atlas/Sites/index.html', '<p>shop</p>', 'utf8');
  await RNFS.writeFile('/sd/Documents/Atlas/notes.md', 'from the folder', 'utf8');
  await RNFS.mkdir(app);
  await RNFS.writeFile(`${app}/notes.md`, 'from the app', 'utf8');
  const confirm = jest.spyOn(Alert, 'alert').mockImplementation(((_t: string, _m: string, buttons: Array<{ text: string; onPress?: () => void }>) => buttons.find((b) => b.text === 'Move')?.onPress?.()) as never);

  const { workspaceDir, resolvePath } = require('../../../src/atlasTools/deviceTools');
  // Files left in the app from before are gathered into the folder the phone was already using.
  expect(await workspaceDir()).toBe('/sd/Documents/Atlas');
  expect(await RNFS.readFile('/sd/Documents/Atlas/notes.md', 'utf8')).toBe('from the folder');
  expect(await RNFS.readFile('/sd/Documents/Atlas/notes (2).md', 'utf8')).toBe('from the app');

  const { AssistantAccessCard } = require('../../../src/components/AssistantAccessCard');
  const view = rtl.render(React.createElement(AssistantAccessCard));
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('file-home-app')); });
  await rtl.waitFor(() => expect(view.getByTestId('file-home-note').props.children).toBe('Files are now kept inside Atlantis. Moved 3 files.'));
  expect(confirm).toHaveBeenCalled();
  expect(await RNFS.readFile(`${app}/Sites/index.html`, 'utf8')).toBe('<p>shop</p>');
  expect(await RNFS.exists('/sd/Documents/Atlas/notes.md')).toBe(false);

  // Turning the permission off and on does not move where files go, and an old path still finds its file.
  granted.on = false;
  expect(await workspaceDir()).toBe(app);
  granted.on = true;
  expect(await workspaceDir()).toBe(app);
  expect(await resolvePath('/sd/Documents/Atlas/Sites/index.html')).toBe(`${app}/Sites/index.html`);
  expect(boundary).toBeTruthy();
});
