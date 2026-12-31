/**
 * Autofill from the person's profile: the open form's empty fields are filled one at a time, and each one is asked about first.
 * Nothing is submitted. Fakes only the WebView (the native page), as the browser test does.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const mockTyped: string[] = [];

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const mockPage = {
    url: 'https://shop.example.com/signup',
    title: 'Sign up',
    text: 'Create your account.',
    elements: [
      { id: 1, kind: 'field', label: 'Full name', inputType: 'text', value: '' },
      { id: 2, kind: 'field', label: 'Email', inputType: 'email', value: '' },
      { id: 3, kind: 'field', label: 'Phone', inputType: 'tel', value: '' },
      { id: 4, kind: 'field', label: 'Password', inputType: 'password' },
      { id: 5, kind: 'field', label: 'Cover letter', inputType: 'text', value: '' },
    ],
  };
  const FakeWebView = React.forwardRef((props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: (script: string) => {
        const requestId = /var REQ = "([^"]+)"/.exec(script)?.[1];
        const action = /var OP = "([^"]+)"/.exec(script)?.[1];
        const epoch = Number(/var EPOCH = (\d+)/.exec(script)?.[1] ?? 0);
        const reply = (body: object) => setTimeout(() => props.onMessage?.({ nativeEvent: { data: JSON.stringify({ atlas: 'browser', requestId, action, epoch, origin: 'https://shop.example.com', ...body }) } }), 0);
        if (script.startsWith('window.location.href')) return setTimeout(() => props.onLoadEnd?.({ nativeEvent: { url: mockPage.url } }), 0);
        if (script.includes('post({ ok: true, snapshot')) return reply({ ok: true, snapshot: mockPage });
        if (script.includes("setAttribute('data-atlas-highlight'") || script.includes('[data-atlas-highlight]')) return reply({ ok: true });
        if (script.includes('setter.set')) { mockTyped.push(script); return reply({ ok: true }); }
        return undefined;
      },
    }));
    return React.createElement(View, { testID: props.testID });
  });
  return { __esModule: true, default: FakeWebView, WebView: FakeWebView };
});

type AlertButton = { text: string; onPress?: () => void };
const pressButton = (args: unknown[], label: string) => (args[2] as AlertButton[]).find((b) => b.text === label)?.onPress?.();

it('fills the name the person allows, skips the email they refuse, and never fills a password or submits', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { BrowserScreen } = require('../../../src/screens/BrowserScreen');
  const { runBrowserTool } = require('../../../src/services/browser/browserTools');
  const { useAutofillProfile } = require('../../../src/services/browser/autofillProfile');
  useAutofillProfile.getState().setField('name', 'Jordan Doe');
  useAutofillProfile.getState().setField('email', 'jordan@example.com');

  rtl.render(React.createElement(BrowserScreen));
  let result = '';
  await rtl.act(async () => { result = await runBrowserTool('browse_open', { url: 'shop.example.com/signup' }); });
  expect(result).toContain('[1] field: Full name');

  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => {
    pressButton(args, alert.mock.calls.length === 1 ? 'Allow' : 'Deny');
  });
  await rtl.act(async () => { result = await runBrowserTool('browse_autofill', {}); });

  expect(alert.mock.calls.map((c) => c[1])).toEqual(['Fill "Full name" with "Jordan Doe"?', 'Fill "Email" with "jordan@example.com"?']);
  expect(mockTyped).toHaveLength(1);
  expect(mockTyped[0]).toContain('Jordan Doe');
  expect(result).toContain('Filled: Full name.');
  expect(result).toContain('Not filled, the person said no: Email.');
  expect(result).toContain('Nothing was submitted');
  alert.mockRestore();

  // With a saved job named, the cover letter field is filled from that job's cover letter.
  const { useJobs } = require('../../../src/jobs/jobStore');
  const { newJob } = require('../../../src/jobs/jobs');
  useAutofillProfile.setState({ profile: { name: '', email: '', phone: '', address: '', city: '', postcode: '' } });
  mockTyped.length = 0;
  const job = { ...newJob({ posting: 'Analyst at Northwind\nSQL' }), coverLetter: 'Dear hiring team, I keep the books.' };
  useJobs.setState({ jobs: [job] });
  const allowAll = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => pressButton(args, 'Allow'));
  await rtl.act(async () => { result = await runBrowserTool('browse_autofill', { job: 'Northwind' }); });
  expect(allowAll.mock.calls[0][1]).toContain('Fill "Cover letter"');
  expect(mockTyped).toHaveLength(1);
  expect(mockTyped[0]).toContain('Dear hiring team, I keep the books.');
  expect(result).toContain('Filled: Cover letter.');
  allowAll.mockRestore();
  expect(await runBrowserTool('browse_autofill', { job: 'Nowhere' })).toContain('No single saved job matches');
});
