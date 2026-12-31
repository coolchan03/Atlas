/** Results from the tools can be copied in one tap, and the button says it worked. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

// The shared setup swaps useNavigation for a stub; one test here follows a real move to the chat.
jest.unmock('@react-navigation/native');
installNativeBoundary({ fs: true });
const React = require('react');
const { Clipboard } = require('react-native');
const { NavigationContainer } = require('@react-navigation/native');
const { render, fireEvent, cleanup } = requireRTL();

afterEach(cleanup);

const mount = (Screen: any) => render(React.createElement(NavigationContainer, null, React.createElement(Screen)));

it('copies a field calculator result and says so', () => {
  const copied = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const { FieldCalcScreen } = require('../../src/screens/FieldCalcScreen');
  const ui = mount(FieldCalcScreen);
  fireEvent.press(ui.getByTestId('solar-copy'));
  expect(copied).toHaveBeenLastCalledWith('334 W panel');
  expect(ui.getByTestId('solar-copy')).toHaveTextContent('Copied');
  copied.mockRestore();
});

it('copies a converted amount', () => {
  const copied = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const { useCurrency } = require('../../src/currency/store');
  useCurrency.getState().set({ from: 'USD', to: 'EUR', amount: '10' });
  useCurrency.getState().setOwn('USD>EUR', 0.5);
  const { CurrencyScreen } = require('../../src/currency/CurrencyScreen');
  const ui = mount(CurrencyScreen);
  fireEvent.press(ui.getByTestId('currency-copy'));
  expect(copied.mock.calls[0][0]).toContain('5');
  expect(copied.mock.calls[0][0]).toContain('EUR');
  copied.mockRestore();
});

it('clears finished tasks in one tap and keeps the failed one', () => {
  const { useTasks } = require('../../src/tasks/taskRegistry');
  const add = (title: string) => useTasks.getState().start({ type: 'download', title });
  const first = add('First file');
  const second = add('Second file');
  const broken = add('Broken file');
  useTasks.getState().finish(first);
  useTasks.getState().finish(second);
  useTasks.getState().fail(broken, 'No space left');
  const { TaskCenterScreen } = require('../../src/tasks/TaskCenterScreen');
  const ui = mount(TaskCenterScreen);
  expect(ui.getByTestId(`task-time-${first}`)).toHaveTextContent(/^Took /);
  fireEvent.press(ui.getByTestId('tasks-clear-finished'));
  expect(ui.queryByTestId(`task-${first}`)).toBeNull();
  expect(ui.queryByTestId(`task-${second}`)).toBeNull();
  expect(ui.getByTestId(`task-${broken}`)).toBeTruthy();
});

it('counts the words on a journal page as they are typed', () => {
  const { JournalScreen } = require('../../src/journal/JournalScreen');
  const ui = mount(JournalScreen);
  expect(ui.queryByTestId('journal-words')).toBeNull();
  fireEvent.changeText(ui.getByTestId('journal-text'), 'Called two new clients today');
  expect(ui.getByTestId('journal-words')).toHaveTextContent('5 words');
});

it('shows how many tools each filter holds', () => {
  const { ToolsLibraryScreen } = require('../../src/toolsLibrary/ToolsLibraryScreen');
  const ui = mount(ToolsLibraryScreen);
  expect(ui.getByTestId('tools-kind-all')).toHaveTextContent(/\d+$/);
  expect(ui.getByTestId('tools-kind-skill')).toHaveTextContent(/Skills \d+$/);
});

it('adds up the space the installed models use', async () => {
  const { useAppStore } = require('../../src/stores');
  useAppStore.setState({ downloadedModels: [
    { id: 'a', name: 'A', fileName: 'a.gguf', filePath: '/a.gguf', fileSize: 1024 ** 3, engine: 'llama' },
    { id: 'b', name: 'B', fileName: 'b.gguf', filePath: '/b.gguf', fileSize: 1024 ** 3, engine: 'llama' },
  ] });
  const { MyModelsScreen } = require('../../src/screens/MyModelsScreen');
  const ui = mount(MyModelsScreen);
  expect(await ui.findByTestId('my-models-total')).toHaveTextContent(/use 2\.1 GB/);
});

it('narrows People to who is due and drafts their check-in in a chat', async () => {
  const { useContacts } = require('../../src/crm/contactStore');
  const { newContact } = require('../../src/crm/contacts');
  const longAgo = Date.now() - 40 * 86_400_000;
  useContacts.getState().add(newContact('Robin', { role: 'client', everyDays: 30 }, longAgo));
  useContacts.getState().add(newContact('Sam', {}, Date.now()));
  const { createNativeStackNavigator } = require('@react-navigation/native-stack');
  const Stack = createNativeStackNavigator();
  const { PeopleScreen } = require('../../src/crm/PeopleScreen');
  const { Text } = require('react-native');
  const Chat = ({ route }: any) => { return React.createElement(Text, { testID: 'chat-start' }, route.params.starter); };
  const ui = render(React.createElement(NavigationContainer, null, React.createElement(Stack.Navigator, null,
    React.createElement(Stack.Screen, { name: 'People', component: PeopleScreen }),
    React.createElement(Stack.Screen, { name: 'Chat', component: Chat }))));
  fireEvent.press(ui.getByTestId('people-due-only'));
  expect(ui.getByTestId('person-Robin')).toBeTruthy();
  expect(ui.queryByTestId('person-Sam')).toBeNull();
  fireEvent.press(ui.getByTestId('person-draft-Robin'));
  expect(await ui.findByTestId('chat-start')).toHaveTextContent(/Draft a short, friendly message to Robin \(client\)/);
});

it('offers the last currency pair to go back to', () => {
  const { useCurrency } = require('../../src/currency/store');
  useCurrency.setState({ from: 'USD', to: 'EUR', amount: '10', recent: [] });
  useCurrency.getState().set({ to: 'GBP' });
  const { CurrencyScreen } = require('../../src/currency/CurrencyScreen');
  const ui = mount(CurrencyScreen);
  fireEvent.press(ui.getByTestId('currency-recent-USD-EUR'));
  expect(useCurrency.getState().to).toBe('EUR');
  expect(ui.getByTestId('currency-recent-USD-GBP')).toBeTruthy();
});

it('runs the code sandbox on Ctrl+Enter and not on a plain Enter', async () => {
  const { CodeSandboxScreen } = require('../../src/screens/CodeSandboxScreen');
  const ui = mount(CodeSandboxScreen);
  const box = ui.getByTestId('code-sandbox-input');
  fireEvent(box, 'keyPress', { nativeEvent: { key: 'Enter' } });
  expect(ui.queryByText('Running…')).toBeNull();
  fireEvent(box, 'keyPress', { nativeEvent: { key: 'Enter', ctrlKey: true } });
  expect(await ui.findByText('Running…')).toBeTruthy();
});

it('says how many results are under each search heading', () => {
  const { SearchScreen } = require('../../src/search/SearchScreen');
  const ui = mount(SearchScreen);
  fireEvent.changeText(ui.getByTestId('search-input'), 'calculator');
  expect(ui.getAllByTestId(/^search-heading-/)[0]).toHaveTextContent(/\(\d+( of \d+)?\)$/);
});

it('makes a browser ask before closing the tab while a download is running', () => {
  const handlers: Array<(e: any) => void> = [];
  const page = (globalThis as any).window;
  const before = page.addEventListener;
  page.addEventListener = (name: string, fn: (e: any) => void) => { if (name === 'beforeunload') handlers.push(fn); };
  const { setBusy } = require('../../web/src/host/busy');
  page.addEventListener = before;
  const close = () => { const e = { preventDefault: jest.fn() }; handlers.forEach((h) => h(e)); return e.preventDefault.mock.calls.length; };
  expect(close()).toBe(0);
  setBusy('download', true);
  expect(close()).toBe(1);
  setBusy('download', false);
  expect(close()).toBe(0);
});
