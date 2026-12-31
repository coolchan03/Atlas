/**
 * From a screen's Connect menu: save what is there to a file, load it back after deleting it, and put it in front of a model.
 * Only the device is faked: the file system and the save and open windows.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

it('saves a screen to a file, brings it back, and shows it to the model', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const RNFS = require('react-native-fs');
  const picker = require('@react-native-documents/picker');
  const { NavigationContext, NavigationRouteContext } = require('@react-navigation/native');
  let saved = '';
  picker.saveDocuments = jest.fn(async ({ sourceUris, fileName }: { sourceUris: string[]; fileName: string }) => {
    saved = await RNFS.readFile(sourceUris[0].replace('file://', ''), 'utf8');
    return [{ name: fileName, uri: 'file:///chosen' }];
  });

  const { PeopleScreen } = require('../../src/crm/PeopleScreen');
  const navigate = jest.fn();
  const view = rtl.render(
    React.createElement(NavigationContext.Provider, { value: { navigate, goBack: jest.fn(), isFocused: () => true, addListener: () => () => {} } },
      React.createElement(NavigationRouteContext.Provider, { value: { key: 'k', name: 'People' } }, React.createElement(PeopleScreen))),
  );
  rtl.fireEvent.changeText(view.getByTestId('people-name'), 'Dana Rivers');
  rtl.fireEvent.changeText(view.getByTestId('people-role'), 'client');
  rtl.fireEvent.press(view.getByTestId('people-add'));

  rtl.fireEvent.press(view.getByTestId('screen-connect'));
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('connect-records-save')); });
  await rtl.waitFor(() => expect(view.getByTestId('connect-records-message').props.children).toContain('Saved as Atlantis-People-'));
  expect(saved).toContain('Dana Rivers');

  // Removing a person asks first.
  const { Alert } = require('react-native');
  jest.spyOn(Alert, 'alert').mockImplementation(((_title: string, _message: string, buttons: { text: string; onPress?: () => void }[]) => { buttons.find((b) => b.text === 'Delete')?.onPress?.(); }) as never);
  rtl.act(() => { rtl.fireEvent.press(view.getByTestId('person-remove-Dana Rivers')); });
  expect(view.queryByTestId('person-Dana Rivers')).toBeNull();

  await RNFS.writeFile('/caches/people.json', saved, 'utf8');
  picker.pick.mockResolvedValue([{ uri: 'file:///caches/people.json', name: 'people.json' }]);
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('connect-records-load')); });
  await rtl.waitFor(() => expect(view.getByTestId('person-Dana Rivers')).toBeTruthy());
  expect(view.getByTestId('connect-records-message').props.children).toContain('nothing was removed');

  // A file that is not one of these is refused with a reason, and changes nothing.
  await RNFS.writeFile('/caches/other.json', '{"hello":1}', 'utf8');
  picker.pick.mockResolvedValue([{ uri: 'file:///caches/other.json', name: 'other.json' }]);
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('connect-records-load')); });
  await rtl.waitFor(() => expect(view.getByTestId('connect-records-message').props.children).toContain('not a file saved from'));
  expect(view.getByTestId('person-Dana Rivers')).toBeTruthy();

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('connect-records-ask')); });
  await rtl.waitFor(() => expect(navigate).toHaveBeenCalledWith('Chat', expect.objectContaining({ starter: expect.stringContaining('Dana Rivers') })));
});

it('keeps a locked or another project out of a saved file', async () => {
  installNativeBoundary({ fs: true });
  const { useOutreach } = require('../../src/outreach/outreachStore');
  const { useProjectStore } = require('../../src/stores/projectStore');
  const { readRecords, describeRecords } = require('../../src/connect/screenRecords');
  useProjectStore.setState({ projects: [{ id: 'open', name: 'Open' }, { id: 'locked', name: 'Locked', protectedBlob: 'sealed' }] as never });
  useOutreach.setState({ byProject: { device: [{ id: 'd', name: 'Device prospect' }], open: [{ id: 'o', name: 'Open prospect' }], locked: [{ id: 'l', name: 'Locked prospect' }] } });
  await new Promise((r) => setTimeout(r, 0));

  expect(describeRecords(await readRecords('Outreach'))).toContain('Device prospect');
  expect(describeRecords(await readRecords('Outreach'))).not.toMatch(/Open prospect|Locked prospect/);
  expect(describeRecords(await readRecords('Outreach', 'open'))).toContain('Open prospect');
  expect(describeRecords(await readRecords('Outreach', 'locked'))).toBe('');
});

it('says what is missing, with a way back, when a screen is opened without what it shows', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const Navigation = require('@react-navigation/native');
  const route = jest.spyOn(Navigation, 'useRoute');
  const { CpaExamScreen } = require('../../src/cpa/CpaScreens');
  const { VacationGameScreen } = require('../../src/vacation/VacationGameScreen');
  const { RecordingDetailScreen } = require('../../src/atlasRecorder/RecordingDetailScreen');
  // A link or a "related screen" button can arrive with no parameters or an empty set of them.
  for (const params of [undefined, {}]) for (const [Screen, testID] of [[CpaExamScreen, 'cpa-exam-none'], [VacationGameScreen, 'vacation-empty'], [RecordingDetailScreen, 'recording-missing']]) {
    route.mockReturnValue({ key: 'k', name: 'x', params });
    const view = rtl.render(React.createElement(Screen));
    expect(view.getByTestId(testID)).toBeTruthy();
    expect(view.getByLabelText('Back')).toBeTruthy();
    view.unmount();
  }
});

it('saves the code in the sandbox to a file under its language', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const RNFS = require('react-native-fs');
  const picker = require('@react-native-documents/picker');
  const files: Array<{ name: string; text: string }> = [];
  picker.saveDocuments = jest.fn(async ({ sourceUris, fileName }: { sourceUris: string[]; fileName: string }) => {
    files.push({ name: fileName, text: await RNFS.readFile(sourceUris[0].replace('file://', ''), 'utf8') });
    return [{ name: fileName, uri: 'file:///chosen' }];
  });
  const { NavigationContainer } = require('@react-navigation/native');
  const { CodeSandboxScreen } = require('../../src/screens/CodeSandboxScreen');
  const view = rtl.render(React.createElement(NavigationContainer, null, React.createElement(CodeSandboxScreen)));
  rtl.fireEvent.changeText(view.getByTestId('code-sandbox-input'), 'console.log(7)');
  rtl.fireEvent.changeText(view.getByTestId('code-sandbox-snippet-name'), 'seven');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('code-sandbox-export')); });
  await rtl.waitFor(() => expect(view.getByTestId('code-sandbox-snippet-notice').props.children).toBe('Saved as seven.js.'));
  expect(files).toEqual([{ name: 'seven.js', text: 'console.log(7)' }]);
});

it('brings checklist ticks back without removing the ones made since', async () => {
  installNativeBoundary({ fs: true });
  const { useChecklists } = require('../../src/atlasTools/checklists');
  const { readRecords, loadRecords, parseRecordsFile } = require('../../src/connect/screenRecords');
  const [first, second] = useChecklists.getState().lists[0].items;
  const listId = useChecklists.getState().lists[0].id;
  useChecklists.getState().toggle(listId, first.id);
  await new Promise((r) => setTimeout(r, 0));
  const file = parseRecordsFile(JSON.stringify(await readRecords('Emergency')));

  useChecklists.getState().reset(listId);
  useChecklists.getState().toggle(listId, second.id);
  await new Promise((r) => setTimeout(r, 0));
  await loadRecords('Emergency', file);
  const done = useChecklists.getState().lists[0].items.filter((i: { done: boolean }) => i.done).map((i: { id: string }) => i.id);
  expect(done).toEqual([first.id, second.id]);
});

it('changes nothing when a file is damaged, and reloads every store it can write', async () => {
  installNativeBoundary({ fs: true });
  const { useContacts } = require('../../src/crm/contactStore');
  const { loadRecords, parseRecordsFile, recordKeys } = require('../../src/connect/screenRecords');
  const { persistedStoreKeys } = require('../../src/atlasTools/storeRegistry');
  const file = (screen: string, stores: Record<string, string>) => parseRecordsFile(JSON.stringify({ format: 'atlas-records', version: 1, screen, stores }));
  const field = Object.keys(useContacts.getState()).find((k) => Array.isArray(useContacts.getState()[k]))!;

  await expect(loadRecords('People', file('People', { 'atlas-contacts': JSON.stringify({ state: { [field]: 'not a list' } }) }))).rejects.toThrow('damaged');
  await expect(loadRecords('People', file('People', { 'atlas-contacts': '{"state":{"' }))).rejects.toThrow();
  expect(useContacts.getState()[field]).toEqual([]);

  // A store that is written but not reloaded would put its old contents straight back.
  const source = require('fs').readFileSync(require('path').join(__dirname, '../../src/connect/screenRecords.ts'), 'utf8');
  const routes = [...source.slice(source.indexOf('const RECORDS'), source.indexOf('export const recordKeys')).matchAll(/\['([^']+)',/g)].map((m) => m[1].split(' ')[0]);
  expect(routes.length).toBeGreaterThan(30);
  expect(routes.flatMap((r) => recordKeys(r)).filter((key: string) => !persistedStoreKeys().includes(key))).toEqual([]);
});
