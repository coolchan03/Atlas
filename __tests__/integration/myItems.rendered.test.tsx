/** The My items screen: the person finds what the AI made, runs an app from its form, edits a sheet cell by hand and deletes an item after asking. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

function open() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const tools = require('../../src/aitools/registry');
  const call = (name: string, args: object) => tools.callTool(name, args);
  const view = () => rtl.render(require('react').createElement(require('../../src/office/ItemsScreen').ItemsScreen));
  return { rtl, call, view, store: require('../../src/artifacts/store').useArtifacts };
}

it('says nothing is there yet, then lists what the AI made and filters it', async () => {
  const { rtl, call, view } = open();
  const v = view();
  expect(v.getByTestId('items-empty')).toBeTruthy();
  await rtl.act(async () => {
    await call('office_create', { kind: 'document', title: 'Trip notes', content: '# Trip' });
    await call('office_create', { kind: 'sheet', title: 'Budget', content: 'a,b\n1,2' });
  });
  expect(v.queryByText(/Trip notes/)).toBeTruthy();
  rtl.fireEvent.press(v.getByTestId('items-filter-sheets'));
  expect(v.queryByText(/Trip notes/)).toBeNull();
  expect(v.queryByText(/Budget/)).toBeTruthy();
  rtl.fireEvent.changeText(v.getByTestId('items-search'), 'zzz');
  expect(v.getByTestId('items-empty')).toBeTruthy();
});

it('runs a mini-app from its form and sets a sheet cell by hand', async () => {
  const { rtl, call, view, store } = open();
  const app: any = await call('app_create', { title: 'Doubler', description: 'Doubles a number for you.', inputs: { n: 'number' }, code: 'return { twice: input.n * 2 };', template: 'Twice is {{twice}}', tests: [{ input: { n: 2 }, expected: { twice: 4 } }] });
  const sheet: any = await call('office_create', { kind: 'sheet', title: 'Sums', content: '1,2' });
  const v = view();
  rtl.fireEvent.press(v.getByTestId(`item-open-${app.result.id}`));
  rtl.fireEvent.changeText(v.getByTestId('item-app-n'), '21');
  rtl.fireEvent.press(v.getByTestId('item-app-run'));
  expect(v.getByTestId('item-app-result').props.children).toBe('Twice is 42');

  rtl.fireEvent.press(v.getByTestId(`item-open-${sheet.result.id}`));
  rtl.fireEvent.changeText(v.getByTestId('item-cell-address'), 'C1');
  rtl.fireEvent.changeText(v.getByTestId('item-cell-value'), '=A1+B1');
  rtl.fireEvent.press(v.getByTestId('item-set-cell'));
  expect(v.getByTestId('item-sheet-row-0').props.children).toBe('1  |  2  |  3');
  expect(JSON.parse(store.getState().get(sheet.result.id).data).cells.C1).toBe('=A1+B1');
});

it('deletes an item only after asking', async () => {
  const { rtl, call, view, store } = open();
  const doc: any = await call('office_create', { kind: 'document', title: 'Old', content: 'x' });
  const v = view();
  rtl.fireEvent.press(v.getByTestId(`item-open-${doc.result.id}`));
  const alert = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(((_t: string, _m: unknown, b: any) => { b?.find((x: any) => x.text === 'Delete')?.onPress?.(); }) as any);
  rtl.fireEvent.press(v.getByTestId('item-delete'));
  expect(alert).toHaveBeenCalledWith('Delete Old?', expect.any(String), expect.any(Array));
  expect(store.getState().artifacts).toHaveLength(0);
});

it('shows the restored or AI-edited text in the editor, so Save cannot undo it', async () => {
  const { rtl, call, view, store } = open();
  const doc: any = await call('office_create', { kind: 'document', title: 'Live', content: 'first' });
  const v = view();
  rtl.fireEvent.press(v.getByTestId(`item-open-${doc.result.id}`));
  expect(v.getByTestId('item-document-text').props.value).toBe('first');
  await rtl.act(async () => { await call('office_edit', { id: doc.result.id, operation: 'append', text: 'second' }); });
  expect(v.getByTestId('item-document-text').props.value).toBe('first\n\nsecond\n');
  rtl.fireEvent.press(v.getByTestId('item-version-0'));
  expect(v.getByTestId('item-document-text').props.value).toBe('first');
  rtl.fireEvent.press(v.getByTestId('item-save'));
  expect(JSON.parse(store.getState().get(doc.result.id).data).text).toBe('first');
});

it('keeps what was typed while the item is unchanged from outside', async () => {
  const { rtl, call, view } = open();
  const doc: any = await call('office_create', { kind: 'document', title: 'Typing', content: 'start' });
  const v = view();
  rtl.fireEvent.press(v.getByTestId(`item-open-${doc.result.id}`));
  rtl.fireEvent.changeText(v.getByTestId('item-document-text'), 'a long unsaved edit');
  rtl.fireEvent.press(v.getByTestId('item-favorite')); // a store update that does not change the text
  expect(v.getByTestId('item-document-text').props.value).toBe('a long unsaved edit');
});

it('clears an old app result when the AI changes the app', async () => {
  const { rtl, call, view } = open();
  const make = (code: string, expected: number) => call('app_create', { title: 'Mult', description: 'Multiplies a number.', inputs: { n: 'number' }, code, template: 'Result {{r}}', tests: [{ input: { n: 2 }, expected: { r: expected } }] });
  const app: any = await make('return { r: input.n * 2 };', 4);
  const v = view();
  rtl.fireEvent.press(v.getByTestId(`item-open-${app.result.id}`));
  rtl.fireEvent.changeText(v.getByTestId('item-app-n'), '5');
  rtl.fireEvent.press(v.getByTestId('item-app-run'));
  expect(v.getByTestId('item-app-result').props.children).toBe('Result 10');
  await rtl.act(async () => { await make('return { r: input.n * 3 };', 6); });
  expect(v.queryByTestId('item-app-result')).toBeNull();
});
