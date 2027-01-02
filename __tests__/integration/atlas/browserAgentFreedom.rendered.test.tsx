/**
 * Agent-browser style freedom on a real browser flow: press a control by its words, fill a field by its label,
 * wait for late content. Fakes only the WebView (the native page). Presses and typing still ask the person,
 * and password fields are still never typed into.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const mockClicked: string[] = [];
const mockTyped: string[] = [];

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const mockPage = {
    url: 'https://shop.example.com/account',
    title: 'Account',
    text: 'Welcome back to your account.',
    elements: [
      { id: 1, kind: 'field', label: 'Email', inputType: 'email', value: '' },
      { id: 2, kind: 'field', label: 'Password', inputType: 'password' },
      { id: 3, kind: 'link', label: 'Learn more', href: 'https://shop.example.com/learn' },
      { id: 4, kind: 'button', label: 'Place order', inputType: 'submit' },
      { id: 5, kind: 'button', label: 'Continue' },
      { id: 6, kind: 'button', label: 'Continue' },
      { id: 7, kind: 'field', label: 'Address', inputType: 'text' },
      { id: 8, kind: 'field', label: 'Address', inputType: 'text' },
    ],
  };
  const FakeWebView = React.forwardRef((props: any, ref: any) => {
    React.useEffect(() => { setTimeout(() => props.onLoadEnd?.({ nativeEvent: { url: 'about:blank' } }), 0); }, []);
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: (script: string) => {
        const requestId = /var REQ = "([^"]+)"/.exec(script)?.[1];
        const action = /var OP = "([^"]+)"/.exec(script)?.[1];
        const epoch = Number(/var EPOCH = (\d+)/.exec(script)?.[1] ?? 0);
        const reply = (body: object) => setTimeout(() => props.onMessage?.({ nativeEvent: { data: JSON.stringify({ atlas: 'browser', requestId, action, epoch, origin: 'https://shop.example.com', ...body }) } }), 0);
        if (script.startsWith('window.location.href')) return setTimeout(() => props.onLoadEnd?.({ nativeEvent: { url: mockPage.url } }), 0);
        if (action === 'snapshot') return reply({ ok: true, snapshot: mockPage });
        if (action === 'find_all') {
          const want = (/var want = clean\("([^"]*)", 160\)/.exec(script)?.[1] ?? '').toLowerCase();
          const kind = (/var wantKind = "([^"]*)"/.exec(script)?.[1] ?? '');
          const words = want.split(' ').filter(Boolean);
          const matches = mockPage.elements.filter((el) => {
            if (kind && el.kind !== kind) return false;
            const hay = `${el.label} ${el.kind}`.toLowerCase();
            return words.length > 0 && words.every((word) => hay.includes(word));
          });
          return reply({ ok: true, matches, totalMatches: matches.length });
        }
        if (action === 'wait') {
          const wantText = (/var wantText = clean\("([^"]*)", 240\)/.exec(script)?.[1] ?? '').toLowerCase();
          const wantUrl = (/var wantUrl = "([^"]*)"/.exec(script)?.[1] ?? '').toLowerCase();
          const foundText = !wantText || mockPage.text.toLowerCase().includes(wantText);
          const foundUrl = !wantUrl || mockPage.url.toLowerCase().includes(wantUrl);
          const found = foundText && foundUrl;
          return reply({ ok: true, found, waitedMs: found ? 120 : 300 });
        }
        if (script.includes("setAttribute('data-atlas-highlight'")) return reply({ ok: true });
        if (script.includes('[data-atlas-highlight]')) return reply({ ok: true });
        if (script.includes('el.click()')) { mockClicked.push(script); return reply({ ok: true }); }
        if (script.includes('setter.set')) { mockTyped.push(script); return reply({ ok: true, observed: { valueMatches: true, sent: false, domChanged: true } }); }
        return undefined;
      },
    }));
    return React.createElement(View, { testID: props.testID });
  });
  return { __esModule: true, default: FakeWebView, WebView: FakeWebView };
});

type AlertButton = { text: string; onPress?: () => void };
const pressButton = (args: unknown[], label: string) => {
  (args[2] as AlertButton[]).find((b) => b.text === label)?.onPress?.();
};

it('presses by words, fills by label and waits for a page, while risky presses still ask', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { BrowserScreen } = require('../../../src/screens/BrowserScreen');
  const { runBrowserTool } = require('../../../src/services/browser/browserTools');
  const { browserService } = require('../../../src/services/browser/browserService');
  browserService.reset();
  const view = rtl.render(React.createElement(BrowserScreen));
  expect(view.getByTestId('browser-web')).toBeTruthy();

  let result = '';
  await rtl.act(async () => { result = await runBrowserTool('browse_open', { url: 'shop.example.com/account' }); });
  expect(result).toContain('Address: https://shop.example.com/account');
  mockClicked.length = 0;
  mockTyped.length = 0;

  // One exact match: the link is pressed without reading the page first and without an alert (routine press).
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => { pressButton(args, 'Deny'); });
  await rtl.act(async () => { result = await runBrowserTool('browse_click_text', { text: 'Learn more' }); });
  expect(alert).not.toHaveBeenCalled();
  expect(mockClicked).toHaveLength(1);
  expect(result).toContain('Pressed "Learn more"');

  // Two controls with the same words: nothing is pressed and both numbers are listed.
  await rtl.act(async () => { result = await runBrowserTool('browse_click_text', { text: 'Continue' }); });
  expect(mockClicked).toHaveLength(1);
  expect(result).toContain('More than one button, link or control matches "Continue"');
  expect(result).toContain('[5] button: Continue');
  expect(result).toContain('[6] button: Continue');
  expect(result).toContain('Use browse_click');

  // A purchase is still shown to the person first, and a no means nothing is pressed.
  await rtl.act(async () => { result = await runBrowserTool('browse_click_text', { text: 'Place order' }); });
  expect(alert).toHaveBeenCalled();
  expect(alert.mock.calls[0][0]).toBe('Let Atlantis continue?');
  expect(alert.mock.calls[0][1]).toContain('press "Place order"');
  expect(result).toContain('did not allow');
  expect(mockClicked).toHaveLength(1);

  // Fill by label finds the field and types through the normal type path.
  await rtl.act(async () => { result = await runBrowserTool('browse_fill', { label: 'Email', text: 'me@example.com' }); });
  expect(mockTyped).toHaveLength(1);
  expect(mockTyped[0]).toContain('me@example.com');
  expect(result).toContain('Typed into "Email"');

  // A password field is never typed into, even when found by label.
  await rtl.act(async () => { result = await runBrowserTool('browse_fill', { label: 'Password', text: 'hunter2' }); });
  expect(mockTyped).toHaveLength(1);
  expect(result).toMatch(/password field/i);

  // Two fields with the same label: nothing is typed and both numbers are listed.
  await rtl.act(async () => { result = await runBrowserTool('browse_fill', { label: 'Address', text: '1 Main St' }); });
  expect(mockTyped).toHaveLength(1);
  expect(result).toContain('More than one field matches "Address"');
  expect(result).toContain('[7] field: Address');
  expect(result).toContain('[8] field: Address');
  expect(result).toContain('Use browse_type');

  // No control matches: a clear reply, no press.
  await rtl.act(async () => { result = await runBrowserTool('browse_click_text', { text: 'Missing control' }); });
  expect(mockClicked).toHaveLength(1);
  expect(result).toContain('No visible button, link or control matches "Missing control"');

  // Wait finds words or part of the address, and says plainly when they do not appear.
  await rtl.act(async () => { result = await runBrowserTool('browse_wait', { text: 'Welcome' }); });
  expect(result).toContain('Waited 120 ms: found the text "Welcome"');
  await rtl.act(async () => { result = await runBrowserTool('browse_wait', { url_contains: '/account' }); });
  expect(result).toContain('found an address containing "/account"');
  await rtl.act(async () => { result = await runBrowserTool('browse_wait', { text: 'slow panel', timeout_ms: 400 }); });
  expect(result).toContain('Waited 300 ms: the text "slow panel" did not appear');

  // Bad arguments fail clearly before touching the page.
  await expect(runBrowserTool('browse_click_text', {})).rejects.toThrow('Missing required parameter: text');
  await expect(runBrowserTool('browse_fill', { label: 'Email' })).rejects.toThrow('Missing required parameter: text');
  await expect(runBrowserTool('browse_wait', {})).rejects.toThrow('Give text or url_contains');
  await expect(runBrowserTool('browse_click_text', { text: 'Continue', kind: 'field' })).rejects.toThrow(/kind must be one of/);

  alert.mockRestore();
  browserService.reset();
  view.unmount();
});
