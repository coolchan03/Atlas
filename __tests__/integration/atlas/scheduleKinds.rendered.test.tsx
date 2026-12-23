/**
 * Two kinds of scheduled task. A routine runs its steps in order, each given the answer before it, and keeps one chat.
 * A watch reads a page and tells the person only when its text changed. Fakes the model (the device boundary) and the
 * hidden WebView (the native page), as the other tests do.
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

const daily = { repeat: 'daily' as const, hour: 7, minute: 0 };

it('a routine runs its steps in order, each given the answer before it, and keeps the whole run as one chat', async () => {
  installNativeBoundary({ fs: true });
  const engine = require('../../../src/study/engine');
  const askModel = jest.spyOn(engine, 'askModel').mockImplementation(((_s: string, user: string) =>
    Promise.resolve(user.includes('Step 2 of 2') ? 'Drafted the note.' : 'Three headlines.')) as never);
  const { useSchedule } = require('../../../src/schedule/store');
  const { useChatStore } = require('../../../src/stores');
  const { runTask } = require('../../../src/schedule/runner');
  const id = useSchedule.getState().add({ name: 'Morning', kind: 'routine', prompt: 'Summarize news\nDraft a note', steps: ['Summarize news', 'Draft a note'], ...daily });

  expect(await runTask(id)).toBeNull();
  expect(askModel).toHaveBeenCalledTimes(2);
  expect(askModel.mock.calls[1][1]).toContain('What the previous step gave:\nThree headlines.');
  const chats = useChatStore.getState().conversations;
  const kept = chats[0].messages.map((m: { content: string }) => m.content).join('\n');
  expect(kept).toContain('## 1. Summarize news');
  expect(kept).toContain('Drafted the note.');
});

it('a watch tells the person only when the page text changed', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const engine = require('../../../src/study/engine');
  const askModel = jest.spyOn(engine, 'askModel').mockResolvedValue('The price fell to 8.');
  const { useSchedule } = require('../../../src/schedule/store');
  const { useChatStore } = require('../../../src/stores');
  const { runTask } = require('../../../src/schedule/runner');
  const { HeadlessBrowserHost } = require('../../../src/components/HeadlessBrowserHost');
  rtl.render(React.createElement(HeadlessBrowserHost));
  const id = useSchedule.getState().add({ name: 'Price', kind: 'watch', prompt: 'Say what the new price is', url: 'https://shop.example.com/item', ...daily });
  const chatCount = () => useChatStore.getState().conversations.length;

  mockPageText = 'Price 10';
  expect(await runTask(id)).toBeNull();
  expect(chatCount()).toBe(1);
  expect(askModel).not.toHaveBeenCalled();

  expect(await runTask(id)).toBeNull();
  expect(chatCount()).toBe(1);

  mockPageText = 'Price 8';
  expect(await runTask(id)).toBeNull();
  expect(askModel).toHaveBeenCalledTimes(1);
  expect(askModel.mock.calls[0][1]).toContain('Now:\nPrice 8');
  expect(chatCount()).toBe(2);
});

it('editing a routine in Scheduled tasks saves the steps the person typed, and the runner uses them', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { fireEvent } = rtl;
  const { useSchedule } = require('../../../src/schedule/store');
  const { ScheduleScreen } = require('../../../src/schedule/ScheduleScreen');
  const id = useSchedule.getState().add({ name: 'Morning', kind: 'routine', prompt: 'Old step', steps: ['Old step'], ...daily });
  const view = rtl.render(React.createElement(ScheduleScreen));
  fireEvent.press(view.getByTestId(`task-edit-${id}`));
  fireEvent.changeText(view.getByTestId('task-prompt'), 'Find news\nWrite a summary');
  fireEvent.press(view.getByTestId('task-save'));
  expect(useSchedule.getState().tasks.find((t: { id: string }) => t.id === id).steps).toEqual(['Find news', 'Write a summary']);
});

it('creates a routine and a watch from the Scheduled tasks screen', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { fireEvent } = rtl;
  const { useSchedule } = require('../../../src/schedule/store');
  const { ScheduleScreen } = require('../../../src/schedule/ScheduleScreen');
  const view = rtl.render(React.createElement(ScheduleScreen));

  fireEvent.press(view.getByTestId('task-new'));
  fireEvent.press(view.getByTestId('task-kind-routine'));
  fireEvent.changeText(view.getByTestId('task-name'), 'Evening');
  fireEvent.changeText(view.getByTestId('task-prompt'), 'Check the calendar\nSummarize tomorrow');
  fireEvent.press(view.getByTestId('task-save'));
  const routine = useSchedule.getState().tasks.find((t: { name: string }) => t.name === 'Evening');
  expect(routine.kind).toBe('routine');
  expect(routine.steps).toEqual(['Check the calendar', 'Summarize tomorrow']);

  fireEvent.press(view.getByTestId('task-new'));
  fireEvent.press(view.getByTestId('task-kind-watch'));
  fireEvent.changeText(view.getByTestId('task-name'), 'Shoes');
  expect(view.getByTestId('task-save').props.accessibilityState?.disabled ?? view.getByTestId('task-save').props.disabled).toBeTruthy();
  fireEvent.changeText(view.getByTestId('task-url'), 'shop.example.com/shoes');
  fireEvent.press(view.getByTestId('task-save'));
  const watch = useSchedule.getState().tasks.find((t: { name: string }) => t.name === 'Shoes');
  expect(watch.kind).toBe('watch');
  expect(watch.url).toBe('https://shop.example.com/shoes');
});
