/* eslint-disable no-new-func -- the fake WebView evaluates sandbox scripts, as the device does */
/** The Feature tests screen runs the real automated checks for coding, tools, agents, steps, books and browser control. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

jest.mock('../../src/services/tools/handlers', () => {
  const actual = jest.requireActual('../../src/services/tools/handlers');
  const directTool = async (call: { id?: string; name: string; arguments?: Record<string, unknown> }) => {
    const start = Date.now();
    try {
      let content: string;
      if (call.name === 'run_code') content = await require('../../src/services/sandbox/sandboxTools').runSandboxTool(call.arguments ?? {});
      else if (call.name === 'run_checks') content = await require('../../src/services/sandbox/sandboxTools').runChecksTool(call.arguments ?? {});
      else if (call.name === 'check_page') content = await require('../../src/services/sandbox/sandboxTools').runCheckPageTool(call.arguments ?? {});
      else if (call.name.startsWith('browse_')) content = await require('../../src/services/browser/browserTools').runBrowserTool(call.name, call.arguments ?? {});
      else return actual.executeToolCall(call);
      return { toolCallId: call.id, name: call.name, content, durationMs: Date.now() - start };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { toolCallId: call.id, name: call.name, content: '', error: message, durationMs: Date.now() - start };
    }
  };
  return { ...actual, executeToolCall: directTool };
});

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const examplePage = {
    url: 'https://example.com/',
    title: 'Example Domain',
    text: 'This domain is for use in documentation examples.',
    elements: [{ id: 1, kind: 'link', label: 'Learn more' }],
  };
  const targetPage = {
    url: 'https://iana.org/help/example-domains',
    title: 'Example Domains',
    text: 'A number of domains such as example.com are maintained for documentation purposes.',
    elements: [],
  };
  let page = examplePage;
  const FakeWebView = React.forwardRef((props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: (script: string) => {
        const requestId = /var REQ = "([^"]+)"/.exec(script)?.[1];
        const action = /var OP = "([^"]+)"/.exec(script)?.[1];
        const epoch = Number(/var EPOCH = (\d+)/.exec(script)?.[1] ?? 0);
        const origin = page.url.replace(/^(https?:\/\/[^/]+).*$/, '$1');
        const reply = (body: object) => setTimeout(() => props.onMessage?.({ nativeEvent: { data: JSON.stringify({ atlas: 'browser', requestId, action, epoch, origin, ...body }) } }), 0);
        if (script.startsWith('window.location.href')) {
          const match = /window\.location\.href = (".*?");/.exec(script);
          const url = match ? JSON.parse(match[1]) : examplePage.url;
          page = url.includes('example.com') ? examplePage : targetPage;
          setTimeout(() => props.onLoadEnd?.({ nativeEvent: { url: page.url } }), 0);
          return;
        }
        if (script.includes('post({ ok: true, snapshot')) { reply({ ok: true, snapshot: page }); return; }
        if (script.includes("setAttribute('data-atlas-highlight'") || script.includes('[data-atlas-highlight]')) { reply({ ok: true }); return; }
        if (script.includes('el.click()')) {
          const id = Number(/byId\((\d+)\)/.exec(script)?.[1]);
          if (id === 1 && page.url === examplePage.url) {
            page = targetPage;
            setTimeout(() => props.onLoadEnd?.({ nativeEvent: { url: page.url } }), 10);
          }
          reply({ ok: true });
          return;
        }
        const win = { location: { href: page.url, origin: page.url.replace(/^(https?:\/\/[^/]+).*$/, '$1') }, ReactNativeWebView: { postMessage: (raw: string) => setTimeout(() => props.onMessage?.({ nativeEvent: { data: raw } }), 0) } };
        new Function('window', script)(win);
      },
    }));
    React.useEffect(() => { setTimeout(() => props.onLoadEnd?.({ nativeEvent: { url: 'about:blank' } }), 0); }, []);
    return React.createElement(View, { testID: props.testID });
  });
  return { __esModule: true, default: FakeWebView, WebView: FakeWebView };
});

const CHECK_IDS = ['model', 'coding-run', 'coding-tests', 'coding-agent', 'tools', 'agent-switch', 'steps', 'book', 'agent-activity', 'browser-control'];

async function renderFeatureTests(rtl: ReturnType<typeof requireRTL>, React: typeof import('react')) {
  const { CodeSandboxHost } = require('../../src/components/CodeSandboxHost');
  const { AgentBrowserHost } = require('../../src/components/AgentBrowserHost');
  const { QualityChecklistScreen } = require('../../src/screens/QualityChecklistScreen');
  rtl.render(React.createElement(React.Fragment, null, React.createElement(CodeSandboxHost), React.createElement(AgentBrowserHost)));
  await rtl.act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  const view = rtl.render(React.createElement(QualityChecklistScreen));
  await rtl.waitFor(() => expect(view.getByTestId('quality-check-summary')).toBeTruthy(), { timeout: 30000 });
  return view;
}

it('skips the model-driven checks when no model is loaded', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const view = await renderFeatureTests(rtl, React);
  for (const id of CHECK_IDS) {
    expect(view.getByTestId(`quality-check-${id}`)).toBeTruthy();
    expect(view.getByTestId(`quality-check-${id}-time`)).toBeTruthy();
  }
  expect(view.getByTestId('quality-check-total')).toBeTruthy();
  const { desktopExtrasAvailable } = require('../../src/windowsHost/host');
  if (desktopExtrasAvailable()) expect(view.getByTestId('quality-check-screen-control')).toBeTruthy();
  else expect(view.queryByTestId('quality-check-screen-control')).toBeNull();
  const summary = view.getByTestId('quality-check-summary').props.children;
  expect(summary).toMatch(/0 passed/);
  expect(summary).toMatch(/skipped/);
  expect(summary).not.toMatch(/failed/);
}, 30000);

/** A scripted model that emits the expected tool call for each feature test, then a final answer. */
function scriptFakeModel(llmService: Record<string, unknown>): void {
  const toolCall = (name: string, args: Record<string, unknown>) => ({ id: `tc-${name}`, name, arguments: args });
  llmService.isModelLoaded = () => true;
  llmService.isCurrentlyGenerating = () => false;
  llmService.supportsToolCalling = () => true;
  llmService.stopGeneration = async () => undefined;
  llmService.generateResponseWithTools = async (messages: Array<{ role: string; content: string }>) => {
    const last = messages[messages.length - 1];
    const tools = messages.filter((m) => m.role === 'tool');
    const system = messages.find((m) => m.role === 'system')?.content ?? '';
    const prompt = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    if (last?.role === 'tool') {
      if (prompt.includes('work_plan tool') && !tools.some((m) => m.content.includes('[x] 1. First step'))) {
        return { fullResponse: '', toolCalls: [toolCall('work_plan', { action: 'done', step: 1 })] };
      }
      return { fullResponse: 'Done.', toolCalls: [] };
    }
    if (prompt.includes('say which agent you are')) {
      if (/skilled writing partner/i.test(system)) return { fullResponse: 'I am a writing partner.', toolCalls: [] };
      if (/business accountant/i.test(system)) return { fullResponse: 'I am a careful bookkeeper.', toolCalls: [] };
      return { fullResponse: 'I am a general helper.', toolCalls: [] };
    }
    if (prompt.includes('single word OK')) return { fullResponse: 'OK', toolCalls: [] };
    if (prompt.includes('calculator tool')) return { fullResponse: '', toolCalls: [toolCall('calculator', { expression: '2 + 2 * 3' })] };
    if (prompt.includes('study_math tool')) return { fullResponse: '', toolCalls: [toolCall('study_math', { action: 'number', input: '{"op":"gcd","a":12,"b":18}' })] };
    if (prompt.includes('random_number tool')) return { fullResponse: '', toolCalls: [toolCall('random_number', { min: '1', max: '10', seed: '7' })] };
    if (prompt.includes('run_code tool')) return { fullResponse: '', toolCalls: [toolCall('run_code', { code: 'assertEqual(6 * 7, 42); console.log("sandbox ok");' })] };
    if (prompt.includes('run_checks tool')) {
      const tests = prompt.includes('"name":"activity"')
        ? '[{"name":"activity","code":"assertEqual(1 + 1, 2);"}]'
        : '[{"name":"adds","code":"assertEqual(2 + 2, 4);"}]';
      return { fullResponse: '', toolCalls: [toolCall('run_checks', { tests })] };
    }
    if (prompt.includes('coding_tasks tool')) return { fullResponse: '', toolCalls: [toolCall('coding_tasks', { action: 'set', steps: 'Write code\nRun tests' })] };
    if (prompt.includes('work_plan tool')) return { fullResponse: '', toolCalls: [toolCall('work_plan', { action: 'set', goal: 'Test a plan', steps: 'First step\nSecond step' })] };
    if (prompt.includes('export_book tool')) return { fullResponse: '', toolCalls: [toolCall('export_book', { title: 'Quality Test Book', documents: '[{"title":"Chapter 1","markdown":"Hello from chapter one."}]' })] };
    if (prompt.includes('check_page tool')) return { fullResponse: '', toolCalls: [toolCall('check_page', { html: '<!doctype html><html><head><title>Quality</title></head><body>Hello</body></html>' })] };
    if (prompt.includes('browse_open to open')) return { fullResponse: '', toolCalls: [toolCall('browse_open', { url: 'https://example.com/' })] };
    if (prompt.includes('Use browse_click')) return { fullResponse: '', toolCalls: [toolCall('browse_click', { id: 1 })] };
    if (prompt.includes('browse_read to read the current browser page')) return { fullResponse: '', toolCalls: [toolCall('browse_read', {})] };
    return { fullResponse: 'OK', toolCalls: [] };
  };
}

it('asks the loaded model to use each tool and reports the real tool results', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { llmService } = require('../../src/services/llm');
  scriptFakeModel(llmService);
  const view = await renderFeatureTests(rtl, React);
  const summary = view.getByTestId('quality-check-summary').props.children;
  expect(summary).toBe('All good: 10 passed.');
  for (const id of CHECK_IDS) {
    expect(view.getByTestId(`quality-check-${id}`)).toBeTruthy();
  }
}, 30000);
