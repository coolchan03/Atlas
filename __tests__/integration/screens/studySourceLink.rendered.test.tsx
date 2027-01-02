/** A citation source in Study opens with the shared link handler and shows a copy fallback when no browser answers. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';
import { seedApp } from '../../harness/monkeySeed';

const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => () => undefined), canGoBack: () => true, getParent: () => ({ navigate: jest.fn() }) };
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: (cb: () => void) => { require('react').useEffect(cb, []); },
  useIsFocused: () => true,
}));

it('opens a study citation source, and offers a copy fallback when the browser cannot open it', async () => {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const ids = seedApp('full');
  const { useStudyStore } = require('../../../src/study/engine');
  const sources = [{ n: 1, doc: 'Notes', part: 1, text: 'A lease is a contract.', url: 'https://example.com/lease' }];
  useStudyStore.getState().add(ids.project, {
    kind: 'explain', createdAt: 17, topic: 'Leases', title: 'Lease answer', text: 'A lease is a contract [1].', sources,
  });
  mockParams = { projectId: ids.project, openAt: 17 };
  const { Linking, Clipboard } = require('react-native');
  const open = jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('No browser handler'));
  const copy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const { StudyScreen } = require('../../../src/screens/StudyScreen');
  const view = rtl.render(React.createElement(StudyScreen));

  expect(view.getByLabelText('Source 1: Notes').props.accessibilityRole).toBe('button');
  rtl.fireEvent.press(view.getByText(/\[1\] Notes/));
  await rtl.waitFor(() => expect(view.getByTestId('study-source-link')).toBeTruthy());
  expect(view.getByTestId('study-source-link').props.accessibilityRole).toBe('link');
  expect(view.getByLabelText('Close source').props.accessibilityRole).toBe('button');
  rtl.fireEvent.press(view.getByTestId('study-source-link'));
  await rtl.waitFor(() => expect(view.getByTestId('study-source-link-error')).toBeTruthy());
  expect(view.getByText(/Could not open the link/)).toBeTruthy();
  expect(open).toHaveBeenCalledWith('https://example.com/lease');
  expect(view.getByText('A lease is a contract [1].')).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('study-source-link-copy'));
  expect(copy).toHaveBeenCalledWith('https://example.com/lease');

  open.mockResolvedValueOnce(true);
  rtl.fireEvent.press(view.getByTestId('study-source-link'));
  await rtl.waitFor(() => expect(view.queryByTestId('study-source-link-error')).toBeNull());
  expect(open).toHaveBeenLastCalledWith('https://example.com/lease');
  view.unmount();
  open.mockRestore();
  copy.mockRestore();
}, 30000);
