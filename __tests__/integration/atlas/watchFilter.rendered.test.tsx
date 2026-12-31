/**
 * A watch that only speaks up for the words the person asked about, keeps what it reported, and hands a result on to a
 * chat. Fakes the model (the device boundary) and the hidden WebView (the native page).
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

let mockPageText = 'Price 10';

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const FakeWebView = React.forwardRef((props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: (script: string) => {
        const requestId = /var REQ = "([^"]+)"/.exec(script)?.[1];
        const action = /var OP = "([^"]+)"/.exec(script)?.[1];
        const epoch = Number(/var EPOCH = (\d+)/.exec(script)?.[1] ?? 0);
        const reply = (body: object) => setTimeout(() => props.onMessage?.({ nativeEvent: { data: JSON.stringify({ atlas: 'browser', requestId, action, epoch, origin: 'https://shop.example.com', ...body }) } }), 0);
        if (script.startsWith('window.location.href')) return setTimeout(() => props.onLoadEnd?.({ nativeEvent: { url: 'https://shop.example.com/item' } }), 0);
        if (script.includes('post({ ok: true, snapshot')) {
          return reply({ ok: true, snapshot: { url: 'https://shop.example.com/item', title: 'Item', text: mockPageText, elements: [] } });
        }
        return undefined;
      },
    }));
    return React.createElement(View, { testID: props.testID });
  });
  return { __esModule: true, default: FakeWebView, WebView: FakeWebView };
});

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }) }));

it('reports only the changes that mention the chosen words, lists them, and opens a chat about one', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const engine = require('../../../src/study/engine');
  const askModel = jest.spyOn(engine, 'askModel').mockResolvedValue('A sale started: 20 percent off.');
  const { useSchedule } = require('../../../src/schedule/store');
  const { useChatStore } = require('../../../src/stores');
  const { runTask } = require('../../../src/schedule/runner');
  const { HeadlessBrowserHost } = require('../../../src/components/HeadlessBrowserHost');
  const { WatchersScreen } = require('../../../src/watchers/WatchersScreen');
  rtl.render(React.createElement(HeadlessBrowserHost));
  const view = rtl.render(React.createElement(WatchersScreen));
  rtl.fireEvent.changeText(view.getByTestId('new-watch-target'), 'shop.example.com/item');
  rtl.fireEvent.changeText(view.getByTestId('new-watch-only'), 'sale, restock');
  rtl.fireEvent.press(view.getByTestId('new-watch-weekly'));
  rtl.fireEvent.press(view.getByTestId('new-watch-hour-18'));
  rtl.fireEvent.press(view.getByTestId('new-watch-add'));
  expect(view.getByTestId('new-watch-note').props.children).toContain('You will only hear about changes that mention: sale, restock.');
  const task = () => useSchedule.getState().tasks[0];
  expect(task()).toMatchObject({ repeat: 'weekly', hour: 18, onlyIf: 'sale, restock' });
  const run = async (text: string) => { mockPageText = text; await rtl.act(async () => { expect(await runTask(task().id)).toBeNull(); }); };

  await run('Price 10');
  await run('Price 8');
  expect(askModel).not.toHaveBeenCalled();
  await run('Price 8\nSummer sale on now');
  expect(view.getByTestId(`watcher-new-${task().id}`)).toBeTruthy();
  expect(view.getByTestId('watchers-summary').props.children).toBe('1 watching, 1 new');

  rtl.fireEvent.press(view.getByTestId(`watcher-history-${task().id}`));
  expect(view.getByText('A sale started: 20 percent off.')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId(`watcher-ask-${task().id}`));
  const [name, params] = mockNavigate.mock.calls[mockNavigate.mock.calls.length - 1];
  expect(name).toBe('Chat');
  expect(params.starter).toContain('A sale started: 20 percent off.');
  expect(useChatStore.getState().conversations.length).toBeGreaterThan(0);
});
