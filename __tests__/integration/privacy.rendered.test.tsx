/** The privacy dashboard: tool calls are counted by kind, a kind switched off is refused before it runs (in the tool layer and in chat), and only names and outcomes are kept. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  const { useAudit } = require('../../src/privacy/audit');
  useAudit.setState({ entries: [], off: {} });
  return { tools, useAudit, rtl: requireRTL(), React: require('react') };
}

it('counts calls by kind and shows the recent ones, without what was in them', async () => {
  const { tools, rtl, React } = setup();
  await tools.callTool('stats', { operation: 'describe', values: [1, 2, 3, 4] });
  await tools.callTool('stats', { operation: 'describe', values: [] }); // fails: still counted
  const { PrivacyScreen } = require('../../src/privacy/PrivacyScreen');
  const view = rtl.render(React.createElement(PrivacyScreen));
  expect(view.getByTestId('privacy-count-calculation').props.children.join('')).toMatch(/2 calls in the last 7 days/);
  expect(view.getByTestId('privacy-count-internet').props.children.join('')).toMatch(/0 calls/);
  expect(view.getByTestId('privacy-entry-0').props.children.join('')).toMatch(/stats · Calculation and notes · failed/);
  expect(view.getByTestId('privacy-entry-1').props.children.join('')).toMatch(/stats · Calculation and notes · ok/);
  expect(JSON.stringify(require('../../src/privacy/audit').useAudit.getState().entries)).not.toMatch(/values|\[1,2,3,4\]/); // no arguments are kept
});

it('refuses a tool whose kind is switched off, before it runs, says so, hides it from discovery and logs it as blocked', async () => {
  const { tools, useAudit, rtl, React } = setup();
  const { PrivacyScreen } = require('../../src/privacy/PrivacyScreen');
  const view = rtl.render(React.createElement(PrivacyScreen));
  rtl.fireEvent(view.getByTestId('privacy-switch-calculation'), 'valueChange', false);
  expect(useAudit.getState().off.calculation).toBe(true);
  let out: any;
  await rtl.act(async () => { out = await tools.callTool('stats', { operation: 'describe', values: [1, 2] }); });
  expect(out.ok).toBe(false);
  expect(out.error).toMatch(/turned off calculation and notes tools in Privacy/);
  expect(tools.findTools('average of numbers').map((s: any) => s.name)).not.toContain('stats');
  expect(useAudit.getState().entries.at(-1)).toMatchObject({ tool: 'stats', family: 'calculation', outcome: 'blocked' });
  expect(view.getByTestId('privacy-count-calculation').props.children.join('')).toMatch(/1 call in the last 7 days, 1 blocked/);
  rtl.fireEvent(view.getByTestId('privacy-switch-calculation'), 'valueChange', true);
  expect((await tools.callTool('stats', { operation: 'describe', values: [1, 2] })).ok).toBe(true);
  rtl.fireEvent.press(view.getByTestId('privacy-clear'));
  expect(view.getByTestId('privacy-empty')).toBeTruthy();
});

it('applies the same switches to the tools the chat calls directly', async () => {
  const { useAudit } = setup();
  const { executeToolCall } = require('../../src/services/tools/handlers');
  useAudit.getState().setOff('internet', true);
  const blocked = await executeToolCall({ id: 'c1', name: 'web_search', arguments: { query: 'weather' } });
  expect(blocked.error).toMatch(/turned off internet tools in Privacy/);
  expect(useAudit.getState().entries.at(-1)).toMatchObject({ tool: 'web_search', family: 'internet', outcome: 'blocked' });
  const ok = await executeToolCall({ id: 'c2', name: 'calculator', arguments: { expression: '2+2' } });
  expect(ok.error).toBeUndefined();
  expect(useAudit.getState().entries.at(-1)).toMatchObject({ tool: 'calculator', family: 'calculation', outcome: 'ok' });
});
