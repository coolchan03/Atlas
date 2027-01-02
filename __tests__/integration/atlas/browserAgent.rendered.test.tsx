/**
 * The browser the model drives: it reads a checkout page, asks the person before it presses
 * Place order, and never types into a password field. Fakes only the WebView (the native page).
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const mockClicked: string[] = [];
const mockTyped: string[] = [];
const mockHighlights: string[] = [];
const mockScrolled: string[] = [];
const mockBack: string[] = [];
const mockKeys: string[] = [];

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const mockPage = {
    url: 'https://shop.example.com/checkout',
    title: 'Checkout',
    text: 'Your order total is $42.',
    elements: [
      { id: 1, kind: 'field', label: 'Email', inputType: 'email', value: '' },
      { id: 2, kind: 'field', label: 'Card password', inputType: 'password' },
      { id: 3, kind: 'button', inputType: 'submit', label: 'Place order' },
      { id: 4, kind: 'button', inputType: 'submit', label: 'Save changes' },
      { id: 5, kind: 'button', inputType: 'submit', label: 'Submit application' },
    ],
  };
  const FakeWebView = React.forwardRef((props: any, ref: any) => {
    React.useEffect(() => { setTimeout(() => props.onLoadEnd?.({ nativeEvent: { url: 'about:blank' } }), 0); }, []);
    React.useImperativeHandle(ref, () => ({
      captureScreenshot: async () => ({ data: 'AAAA', width: 400, height: 800, capturedAt: Date.now() }),
      locateVisual: async (query: string) => (query === 'Save changes' ? { x: 120, y: 300 } : null),
      injectJavaScript: (script: string) => {
        const requestId = /var REQ = "([^"]+)"/.exec(script)?.[1];
        const action = /var OP = "([^"]+)"/.exec(script)?.[1];
        const epoch = Number(/var EPOCH = (\d+)/.exec(script)?.[1] ?? 0);
        const reply = (body: object) => setTimeout(() => props.onMessage?.({ nativeEvent: { data: JSON.stringify({ atlas: 'browser', requestId, action, epoch, origin: 'https://shop.example.com', ...body }) } }), 0);
        if (script.startsWith('window.location.href')) return setTimeout(() => props.onLoadEnd?.({ nativeEvent: { url: mockPage.url } }), 0);
        if (script.includes('var hit = findElement(')) return reply({ ok: true, found: false });
        if (script.includes('post({ ok: true, snapshot')) return reply({ ok: true, snapshot: mockPage });
        if (script.includes("setAttribute('data-atlas-highlight'")) { mockHighlights.push('on'); return reply({ ok: true }); }
        if (script.includes('[data-atlas-highlight]')) return reply({ ok: true });
        if (script.includes('el.click()')) { mockClicked.push(script); return reply({ ok: true }); }
        if (script.includes('setter.set')) { mockTyped.push(script); return reply({ ok: true }); }
        if (script.includes('window.scrollBy(0,')) { mockScrolled.push(script); return reply({ ok: true }); }
        if (script.includes('history.back()')) { mockBack.push(script); return reply({ ok: true }); }
        if (script.includes("KeyboardEvent('keydown'")) { mockKeys.push(script); return reply({ ok: true }); }
        return undefined;
      },
    }));
    return React.createElement(View, { testID: props.testID });
  });
  return { __esModule: true, default: FakeWebView, WebView: FakeWebView };
});

type AlertButton = { text: string; onPress?: () => void };
/** Presses the named button on the alert the app shows (args: title, message, buttons). */
const pressButton = (args: unknown[], label: string) => {
  (args[2] as AlertButton[]).find((b) => b.text === label)?.onPress?.();
};

it('reads a checkout page, asks before pressing Place order, and never types into a password field', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { BrowserScreen } = require('../../../src/screens/BrowserScreen');
  const { runBrowserTool } = require('../../../src/services/browser/browserTools');

  const view = rtl.render(React.createElement(BrowserScreen));
  expect(view.getByTestId('browser-web')).toBeTruthy();

  let result = '';
  await rtl.act(async () => { result = await runBrowserTool('browse_open', { url: 'shop.example.com/checkout' }); });
  expect(result).toContain('Address: https://shop.example.com/checkout');
  expect(result).toContain('[3] button: Place order');
  expect(result).toContain('password field');

  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => {
    pressButton(args, 'Deny');
  });
  await rtl.act(async () => { result = await runBrowserTool('browse_click', { id: 3 }); });
  expect(alert.mock.calls[0][0]).toBe('Let Atlantis continue?');
  expect(alert.mock.calls[0][1]).toContain('press "Place order"');
  expect(result).toContain('did not allow');
  expect(mockClicked).toHaveLength(0);

  alert.mockImplementation((...args: unknown[]) => {
    pressButton(args, 'Allow');
  });
  await rtl.act(async () => { result = await runBrowserTool('browse_click', { id: 3 }); });
  expect(mockClicked).toHaveLength(1);
  expect(result).toContain('Pressed "Place order"');

  await rtl.act(async () => { result = await runBrowserTool('browse_type', { id: 2, text: 'hunter2' }); });
  expect(result).toContain('password field');
  expect(mockTyped).toHaveLength(0);

  await rtl.act(async () => { result = await runBrowserTool('browse_type', { id: 1, text: 'me@example.com' }); });
  expect(result).toContain('Typed into "Email"');
  expect(mockTyped).toHaveLength(1);
  alert.mockRestore();
});

/** Presses the button with the given label on the alert, and returns the labels the alert offered. */
const alertLabels = (args: unknown[]) => (args[2] as AlertButton[]).map((b) => b.text);

it('a routine press on a site the person allows goes through without asking again; purchases still ask', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { BrowserScreen } = require('../../../src/screens/BrowserScreen');
  const { runBrowserTool } = require('../../../src/services/browser/browserTools');

  const view = rtl.render(React.createElement(BrowserScreen));
  let result = '';
  await rtl.act(async () => { result = await runBrowserTool('browse_open', { url: 'shop.example.com/checkout' }); });
  expect(result).toContain('[4] button: Save changes');

  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => { pressButton(args, 'Always on this site'); });
  const clicksBefore = mockClicked.length;
  await rtl.act(async () => { result = await runBrowserTool('browse_click', { id: 4 }); });
  expect(alertLabels(alert.mock.calls[0])).toEqual(['Deny', 'Allow', 'Always on this site']);
  expect(result).toContain('Pressed "Save changes"');

  // Now granted: the next routine press goes straight through.
  alert.mockClear();
  await rtl.act(async () => { result = await runBrowserTool('browse_click', { id: 4 }); });
  expect(alert).not.toHaveBeenCalled();
  expect(mockClicked.length).toBe(clicksBefore + 2);
  expect(view.getByTestId('browser-sites')).toBeTruthy();

  // A purchase on the same site still asks, and does not offer "always".
  alert.mockImplementation((...args: unknown[]) => { pressButton(args, 'Deny'); });
  await rtl.act(async () => { result = await runBrowserTool('browse_click', { id: 3 }); });
  expect(alertLabels(alert.mock.calls[0])).toEqual(['Deny', 'Allow']);
  expect(result).toContain('did not allow');

  // Every press is shown first: outlined on the page before anything is pressed.
  expect(mockHighlights.length).toBeGreaterThanOrEqual(3);

  // Removing the site makes routine presses ask again.
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('revoke-shop.example.com')); });
  alert.mockClear();
  alert.mockImplementation((...args: unknown[]) => { pressButton(args, 'Deny'); });
  await rtl.act(async () => { result = await runBrowserTool('browse_click', { id: 4 }); });
  expect(alert).toHaveBeenCalledTimes(1);
  alert.mockRestore();
});


it('a site grant does not auto-press Submit application without the apply switch', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { BrowserScreen } = require('../../../src/screens/BrowserScreen');
  const { runBrowserTool } = require('../../../src/services/browser/browserTools');
  const { useSiteGrants } = require('../../../src/services/browser/siteGrants');
  useSiteGrants.setState({ sites: {}, applySites: {}, submissions: [] });
  useSiteGrants.getState().grant('shop.example.com');
  rtl.render(React.createElement(BrowserScreen));
  let result = '';
  await rtl.act(async () => { result = await runBrowserTool('browse_open', { url: 'shop.example.com/checkout' }); });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => { pressButton(args, 'Deny'); });
  const before = mockClicked.length;
  await rtl.act(async () => { result = await runBrowserTool('browse_click', { id: 5 }); });
  expect(alert).toHaveBeenCalledTimes(1);
  expect(alert.mock.calls[0][0]).toBe('Let Atlantis continue?');
  expect(result).not.toContain('Pressed "Submit application"');
  expect(mockClicked.length).toBe(before);
  alert.mockRestore();
});

it('submits an application without asking once the person allows it for the site, never presses Place order, and logs the send', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { ApplySitesSection } = require('../../../src/screens/ApplySitesSection');
  const { useSiteGrants } = require('../../../src/services/browser/siteGrants');
  const { BrowserScreen } = require('../../../src/screens/BrowserScreen');
  const { runBrowserTool } = require('../../../src/services/browser/browserTools');
  useSiteGrants.setState({ sites: {}, applySites: {}, submissions: [] });

  // The person turns it on for the open site, on the switch they can see.
  const section = rtl.render(React.createElement(ApplySitesSection, { address: 'https://shop.example.com/checkout' }));
  rtl.fireEvent(section.getByTestId('apply-switch'), 'valueChange', true);
  expect(Object.keys(useSiteGrants.getState().applySites)).toEqual(['shop.example.com']);

  rtl.render(React.createElement(BrowserScreen));
  let result = '';
  await rtl.act(async () => { result = await runBrowserTool('browse_open', { url: 'shop.example.com/checkout' }); });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => { pressButton(args, 'Deny'); });

  const before = mockClicked.length;
  await rtl.act(async () => { result = await runBrowserTool('browse_click', { id: 5 }); });
  expect(alert).not.toHaveBeenCalled();
  expect(result).toContain('Pressed "Submit application"');
  expect(mockClicked.length).toBe(before + 1);
  expect(useSiteGrants.getState().submissions[0]).toMatchObject({ host: 'shop.example.com' });

  // A purchase button is never covered, so it still asks, and the answer here is no.
  await rtl.act(async () => { result = await runBrowserTool('browse_click', { id: 3 }); });
  expect(alert).toHaveBeenCalledTimes(1);
  expect(result).toContain('did not allow');
  alert.mockRestore();
});

it('works on a page in the background when the person chose not to watch, and the Browser screen does not open', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { AgentBrowserHost } = require('../../../src/components/AgentBrowserHost');
  const { useSiteGrants } = require('../../../src/services/browser/siteGrants');
  const { browserService } = require('../../../src/services/browser/browserService');
  const { navigationRef } = require('../../../src/utils/navigationRef');
  const { runBrowserTool } = require('../../../src/services/browser/browserTools');
  browserService.reset();
  useSiteGrants.setState({ hideAgent: true });
  const opened = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => undefined as never);

  const host = rtl.render(React.createElement(AgentBrowserHost));
  expect(host.getByTestId('agent-browser-hidden')).toBeTruthy();

  let result = '';
  await rtl.act(async () => { result = await runBrowserTool('browse_open', { url: 'shop.example.com/checkout' }); });
  expect(result).toContain('Address: https://shop.example.com/checkout');
  expect(result).toContain('[4] button: Save changes');
  expect(opened).not.toHaveBeenCalled();

  // With the setting off, nothing is mounted and the page is not hidden any more.
  useSiteGrants.setState({ hideAgent: false });
  host.rerender(React.createElement(AgentBrowserHost));
  expect(host.queryByTestId('agent-browser-hidden')).toBeNull();
  opened.mockRestore();
});


it('scrolls the page, goes back and presses a key on Android and Windows browsers', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { BrowserScreen } = require('../../../src/screens/BrowserScreen');
  const { runBrowserTool } = require('../../../src/services/browser/browserTools');
  rtl.render(React.createElement(BrowserScreen));
  let result = '';
  await rtl.act(async () => { result = await runBrowserTool('browse_open', { url: 'shop.example.com/checkout' }); });
  expect(result).toContain('Address: https://shop.example.com/checkout');

  await rtl.act(async () => { result = await runBrowserTool('browse_scroll', { direction: 'down', amount: 500 }); });
  expect(result).toContain('Scrolled down 500 pixels');
  expect(mockScrolled.some((s) => s.includes('window.scrollBy(0, 1 * 500)'))).toBe(true);

  await rtl.act(async () => { result = await runBrowserTool('browse_back', {}); });
  expect(result).toContain('Went back one page');
  expect(mockBack.length).toBeGreaterThan(0);

  const { Alert } = require('react-native');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => { pressButton(args, 'Allow'); });
  await rtl.act(async () => { result = await runBrowserTool('browse_key', { key: 'Enter' }); });
  expect(alert).toHaveBeenCalledTimes(1);
  expect(alert.mock.calls[0][0]).toBe('Let Atlantis press a key?');
  expect(alert.mock.calls[0][1]).toContain('press Enter');
  expect(result).toContain('Pressed Enter');
  expect(mockKeys.some((s) => s.includes('"Enter"'))).toBe(true);
  alert.mockRestore();
});

it('captures a screenshot, locates a control by its words, and taps with screenshot-scaled coordinates (L02)', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { BrowserScreen } = require('../../../src/screens/BrowserScreen');
  const { browserService } = require('../../../src/services/browser/browserService');
  const { runBrowserTool } = require('../../../src/services/browser/browserTools');
  browserService.reset();
  const view = rtl.render(React.createElement(BrowserScreen));
  let result = '';
  await rtl.act(async () => { result = await runBrowserTool('browse_open', { url: 'shop.example.com/checkout' }); });
  mockClicked.length = 0;

  await rtl.act(async () => { result = await runBrowserTool('browse_read', { find: 'Save changes' }); });
  expect(result).toContain('[6] button: Save changes');

  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => {
    pressButton(args, 'Allow');
  });
  await rtl.act(async () => { result = await runBrowserTool('browse_click', { id: 6 }); });
  expect(result).toContain('screenshot fallback');
  expect(mockClicked).toHaveLength(1);
  expect(mockClicked[0]).toContain('120 * ((window.innerWidth || 400) / 400)');
  expect(mockClicked[0]).toContain('300 * ((window.innerHeight || 800) / 800)');
  alert.mockRestore();
  browserService.reset();
  view.unmount();
});
