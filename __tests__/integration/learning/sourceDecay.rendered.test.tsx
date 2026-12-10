/**
 * Source decay on the learning reliability screen. The link check is off by default and makes no request; once the person
 * switches it on, each saved page is asked for its status (HEAD) and shown as still there, moved, or gone.
 * Fakes only the network (fetch) and the device storage through the native boundary.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';
import { doMockRealSqlite } from '../../harness/sqliteFake';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
}));

const respond = (url: string) => {
  if (url === 'https://old.example/page') return Promise.resolve({ status: 404, url });
  if (url === 'https://moved.example/a') return Promise.resolve({ status: 200, url: 'https://moved.example/new-a' });
  return Promise.reject(new Error('offline'));
};

it('makes no request while the link check is off, then shows each page as gone, moved, or not checked', async () => {
  installNativeBoundary({ fs: true });
  doMockRealSqlite();
  const rtl = requireRTL();
  const React = require('react');
  const { LearningReliabilityScreen } = require('../../../src/screens/LearningReliabilityScreen');
  const { useSourceDecay } = require('../../../src/learning/sourceDecayStore');
  useSourceDecay.setState({ optIn: false, urls: [], results: {} });
  const fetchSpy = jest.fn((url: string, _init?: { method?: string }) => respond(url));
  (global as any).fetch = fetchSpy;

  const screen = rtl.render(React.createElement(LearningReliabilityScreen));
  for (const url of ['https://old.example/page', 'https://moved.example/a']) {
    rtl.fireEvent.changeText(screen.getByTestId('source-decay-input'), url);
    rtl.fireEvent.press(screen.getByTestId('source-decay-add'));
  }
  expect(screen.getAllByTestId('source-decay-item')).toHaveLength(2);

  // Off: pressing Check does nothing and asks no page.
  rtl.fireEvent.press(screen.getByTestId('source-decay-check'));
  await rtl.act(async () => { await Promise.resolve(); });
  expect(fetchSpy).not.toHaveBeenCalled();

  // On: each page is asked once with a HEAD request, and the results are shown.
  rtl.fireEvent.press(screen.getByTestId('source-decay-toggle'));
  rtl.fireEvent.press(screen.getByTestId('source-decay-check'));
  await rtl.waitFor(() => expect(screen.getAllByTestId('source-decay-result').map((n: any) => n.props.children)).toEqual([
    'Gone (not found)',
    'Moved to a new address',
  ]));
  expect(fetchSpy).toHaveBeenCalledTimes(2);
  expect(fetchSpy.mock.calls[0][1]).toMatchObject({ method: 'HEAD' });
});
