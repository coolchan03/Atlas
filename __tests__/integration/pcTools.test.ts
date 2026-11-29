/**
 * The PC control tools as the model calls them. The host (the Windows app's main process) is the only fake: these tests check that the
 * tools exist only where the host does, send the right action, and pass the host's refusals back as plain sentences.
 */
import { installNativeBoundary } from '../harness/nativeBoundary';

function setup(host?: (action: string, args: any) => any) {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const calls: Array<[string, any]> = [];
  (globalThis as any).atlasHost = host ? { control: { call: async (action: string, args: any) => { calls.push([action, args]); return host(action, args); } } } : undefined;
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  return { calls, tools, call: (name: string, args: object): Promise<any> => tools.callTool(name, args) };
}
afterEach(() => { delete (globalThis as any).atlasHost; });

it('does not offer PC tools outside the Windows app, and says so when one is named', async () => {
  const { tools, call } = setup();
  expect(tools.findTools('run a command in powershell').map((s: any) => s.name)).not.toContain('pc_shell');
  expect((await call('pc_shell', { command: 'dir' })).error).toMatch(/only available in the Atlas app for Windows/);
});

it('finds the tools in the Windows app and sends the right action for each operation', async () => {
  const { tools, calls, call } = setup((action) => ({ ok: true, result: { action } }));
  expect(tools.findTools('open a terminal and run a command').map((s: any) => s.name)).toContain('pc_shell');
  expect(tools.findTools('click the mouse on the screen').map((s: any) => s.name)).toContain('pc_mouse');

  await call('pc_shell', { command: 'Get-ChildItem', timeoutSeconds: 5 });
  await call('pc_mouse', { operation: 'double_click', x: 10, y: 20 });
  await call('pc_mouse', { operation: 'scroll', amount: -3 });
  await call('pc_keys', { operation: 'press', keys: 'ctrl+c' });
  await call('pc_windows', { operation: 'focus', title: 'Notepad' });
  await call('pc_clipboard', { operation: 'write', text: 'hi' });
  await call('pc_browser', { operation: 'click', text: 'Sign in' });
  await call('pc_open', { target: 'https://example.com' });
  expect(calls).toEqual([
    ['shell.run', { command: 'Get-ChildItem', shell: undefined, cwd: undefined, timeoutMs: 5000 }],
    ['mouse.click', { x: 10, y: 20, double: true }],
    ['mouse.scroll', { amount: -3 }],
    ['keys.press', { keys: 'ctrl+c' }],
    ['windows.focus', { title: 'Notepad' }],
    ['clipboard.write', { text: 'hi' }],
    ['browser.click', { selector: undefined, text: 'Sign in' }],
    ['open.target', { target: 'https://example.com' }],
  ]);
});

it('returns the host\'s answer, its refusals and a wrong operation as sentences', async () => {
  const { call } = setup((action) => (action === 'shell.run' ? { ok: false, error: 'Control of this PC is switched off. The person can turn it on from the Control menu in Atlas.' } : { ok: true, result: { x: 5, y: 6 } }));
  expect((await call('pc_mouse', { operation: 'position' })).result).toEqual({ x: 5, y: 6 });
  expect((await call('pc_shell', { command: 'dir' })).error).toMatch(/switched off/);
  expect((await call('pc_mouse', { operation: 'teleport' })).error).toMatch(/not right|operation/);
  expect((await call('pc_shell', {})).error).toMatch(/command/);
});
