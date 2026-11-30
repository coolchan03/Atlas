/**
 * The AI tools screen: the person sees the tools the AI made, switches one off, changes its code (which must still pass its tests), tries it,
 * goes back to an earlier version, renames it and deletes it. Real screen, artifact store and sandbox; the only fake is the Alert.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

const TIP = 'const tip = input.bill * input.percent / 100; return { tip, total: input.bill + tip };';
function open() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const user = require('../../src/aitools/userTools');
  const saved = user.saveUserTool({ name: 'tip_calculator', description: 'Tip and total for a bill.', code: TIP, input: { bill: { type: 'number', required: true }, percent: { type: 'number', required: true } }, tests: [{ input: { bill: 80, percent: 15 }, expected: { tip: 12, total: 92 } }] });
  const view = rtl.render(React.createElement(require('../../src/aitools/AIToolsScreen').AIToolsScreen));
  return { rtl, view, user, saved, store: require('../../src/artifacts/store').useArtifacts, tools: require('../../src/aitools/registry') };
}

it('says so when the AI has made no tools, and lists the ones that come with Atlas', () => {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const view = rtl.render(require('react').createElement(require('../../src/aitools/AIToolsScreen').AIToolsScreen));
  expect(view.getByTestId('ai-tools-empty')).toBeTruthy();
  expect(view.queryByTestId('builtin-loan_calculator')).toBeNull(); // folded away until asked for
  rtl.fireEvent.press(view.getByTestId('ai-tools-builtin-toggle'));
  expect(rtl.within(view.getByTestId('builtin-loan_calculator')).queryByText(/Payment, total interest and a year-by-year table/)).toBeTruthy();
});

it('shows a tool the AI made with its version and tests, and a switch that takes it away from the AI', async () => {
  const { rtl, view, tools, store } = open();
  const card = view.getByTestId('ai-tool-tip_calculator');
  expect(rtl.within(card).queryByText('Version 1 · 1 test passed')).toBeTruthy();
  expect(tools.findTools('tip calculator').map((s: any) => s.name)).toContain('tip_calculator');
  rtl.fireEvent(view.getByTestId('ai-tool-enabled-tip_calculator'), 'valueChange', false);
  expect(store.getState().artifacts[0].disabled).toBe(true);
  expect(tools.findTools('tip calculator').map((s: any) => s.name)).not.toContain('tip_calculator'); // the AI no longer finds it
  expect((await tools.callTool('tip_calculator', { bill: 10, percent: 10 }) as any).error).toMatch(/There is no tool called/);
  rtl.fireEvent(view.getByTestId('ai-tool-enabled-tip_calculator'), 'valueChange', true);
  expect(tools.findTools('tip calculator').map((s: any) => s.name)).toContain('tip_calculator');
});

it('refuses a code change that breaks the tests, accepts a good one as the next version, and lets the person try it', () => {
  const { rtl, view, tools } = open();
  rtl.fireEvent.press(view.getByTestId('ai-tool-open-tip_calculator'));
  rtl.fireEvent.changeText(view.getByTestId('ai-tool-code'), 'return 0;');
  rtl.fireEvent.press(view.getByTestId('ai-tool-save'));
  expect(rtl.within(view.getByTestId('ai-tool-message')).queryByText(/Test 1: .* should give \{"tip":12,"total":92\} but gave 0/)).toBeTruthy();

  rtl.fireEvent.changeText(view.getByTestId('ai-tool-code'), 'const tip = Math.round(input.bill * input.percent) / 100; return { tip, total: input.bill + tip };');
  rtl.fireEvent.press(view.getByTestId('ai-tool-save'));
  expect(view.getByTestId('ai-tool-message').props.children).toBe('Saved as a new version.');
  expect(rtl.within(view.getByTestId('ai-tool-tip_calculator')).queryByText(/Version 2/)).toBeTruthy();

  rtl.fireEvent.changeText(view.getByTestId('ai-tool-test-input'), '{"bill": 45.5, "percent": 20}');
  rtl.fireEvent.press(view.getByTestId('ai-tool-test'));
  expect(JSON.parse(view.getByTestId('ai-tool-result').props.children)).toEqual({ tip: 9.1, total: 54.6 });
  rtl.fireEvent.changeText(view.getByTestId('ai-tool-test-input'), 'not json');
  rtl.fireEvent.press(view.getByTestId('ai-tool-test'));
  expect(view.getByTestId('ai-tool-result').props.children).toMatch(/^Failed: /);
  expect(tools.findTools('tip').length).toBeGreaterThan(0);
});

it('goes back to an earlier version, renames the tool (not to a name that is taken) and deletes it after asking', async () => {
  const { rtl, view, user, store, tools } = open();
  user.editToolCode(store.getState().artifacts[0].id, `${TIP}\n// second`);
  rtl.fireEvent.press(view.getByTestId('ai-tool-open-tip_calculator'));
  expect(rtl.within(view.getByTestId('ai-tool-tip_calculator')).queryByText(/Earlier versions/)).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('ai-tool-version-0'));
  expect(view.getByTestId('ai-tool-message').props.children).toBe('Went back to version 1.');
  expect(JSON.parse(store.getState().artifacts[0].data).version).toBe(1);
  expect(view.getByTestId('ai-tool-code').props.value).toBe(TIP);

  rtl.fireEvent.changeText(view.getByTestId('ai-tool-rename-input'), 'stats');
  rtl.fireEvent.press(view.getByTestId('ai-tool-rename'));
  expect(view.getByTestId('ai-tool-message').props.children).toMatch(/already a tool name/);
  rtl.fireEvent.changeText(view.getByTestId('ai-tool-rename-input'), 'restaurant_tip');
  rtl.fireEvent.press(view.getByTestId('ai-tool-rename'));
  expect((await tools.callTool('restaurant_tip', { bill: 100, percent: 10 })).ok).toBe(true);

  const alert = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(((_t: string, _m: unknown, buttons: any) => { buttons?.find((b: any) => b.text === 'Delete')?.onPress?.(); }) as any);
  rtl.fireEvent.press(view.getByTestId('ai-tool-delete'));
  expect(alert).toHaveBeenCalledWith('Delete restaurant_tip?', expect.any(String), expect.any(Array));
  expect(store.getState().artifacts).toHaveLength(0);
  expect(view.queryByTestId('ai-tool-restaurant_tip')).toBeNull();
  expect(view.getByTestId('ai-tools-empty')).toBeTruthy();
});
