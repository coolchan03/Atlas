/** Roundtable options, per-side research, thinking status, rerun, archive, restore and confirmed delete. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

const prompts: string[] = [];
let mockCapability: 'ok' | 'unsupported' = 'ok';
let capturedOptions: { roleThinking?: Record<string, string> } | undefined;

jest.mock('../../src/services/tools/webSearchProviders', () => ({ searchWeb: jest.fn() }));
jest.mock('../../src/roundtable/localModel', () => ({
  roundtableModelInfo: () => ({ mode: 'local', name: 'Test model', id: 'test-model' }),
  roundtableModelNote: () => 'Test model note.',
  createRoundtable: (_shouldStop: () => boolean, options: { roleThinking?: Record<string, string> }) => {
    capturedOptions = options;
    let thinking: 'off' | 'applied' | 'unsupported' = 'off';
    return {
      mode: 'local',
      ask: async (system: string, user: string, askOpts?: { roleId?: string }) => {
        prompts.push(`${system}\n${user}`);
        const wantsThinking = !!askOpts?.roleId && options?.roleThinking?.[askOpts.roleId] === 'high';
        thinking = wantsThinking ? (mockCapability === 'ok' ? 'applied' : 'unsupported') : 'off';
        if (/You are Pro/.test(system)) return 'Pro point about costs.';
        if (/You are Con/.test(system)) return 'Con point about shops.';
        return 'Verdict: Pro. Costs were better supported.';
      },
      useModel: async () => undefined,
      modelUsed: () => 'test-model',
      thinkingUsed: () => thinking,
      restore: async () => undefined,
    };
  },
}));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));

const mount = () => {
  installNativeBoundary({ fs: true });
  const { searchWeb } = require('../../src/services/tools/webSearchProviders');
  searchWeb.mockReset().mockImplementation(async (query: string) => ({
    results: /arguments for/.test(query)
      ? [{ title: 'Pro evidence', snippet: 'Cars crowd streets', url: 'https://pro.example/a' }]
      : [{ title: 'Con evidence', snippet: 'Shops need drivers', url: 'https://con.example/b' }],
    provider: 'test', notes: [],
  }));
  const { useRoundtables } = require('../../src/roundtable/store');
  useRoundtables.setState({ sessions: [], archived: [] });
  const rtl = requireRTL();
  const React = require('react');
  const { RoundtableScreen } = require('../../src/roundtable/RoundtableScreen');
  return { rtl, view: rtl.render(React.createElement(RoundtableScreen)), useRoundtables };
};

beforeEach(() => {
  prompts.length = 0;
  mockCapability = 'ok';
  capturedOptions = undefined;
});

it('uses chosen answer length, per-role thinking and independent cited research, and shows each source', async () => {
  const { rtl, view } = mount();
  rtl.fireEvent.press(view.getByTestId('roundtable-format-debate'));
  rtl.fireEvent.press(view.getByTestId('roundtable-length-brief'));
  expect(view.getByTestId('roundtable-length-hint').props.children).toMatch(/700 characters/);
  rtl.fireEvent.press(view.getByTestId('roundtable-thinking-pro-high'));
  expect(view.getByTestId('roundtable-thinking-pro-high').props.accessibilityState).toMatchObject({ selected: true });
  rtl.fireEvent(view.getByTestId('roundtable-research'), 'valueChange', true);
  rtl.fireEvent.press(view.getByTestId('roundtable-rounds-decrement'));
  rtl.fireEvent.press(view.getByTestId('roundtable-rounds-decrement'));
  rtl.fireEvent.changeText(view.getByTestId('roundtable-topic'), 'Should cities ban cars downtown?');
  rtl.fireEvent.press(view.getByTestId('roundtable-start'));

  await rtl.waitFor(() => expect(view.getByText(/Verdict: Pro/)).toBeTruthy(), { timeout: 8000 });
  expect(capturedOptions?.roleThinking).toEqual({ pro: 'high' });
  expect(prompts[0]).toContain('Answer length: Brief.');
  expect(prompts[0]).toContain('Pro evidence');
  expect(prompts[0]).not.toContain('Con evidence');
  expect(prompts[1]).toContain('Con evidence');
  expect(prompts[1]).not.toContain('Pro evidence');
  expect(view.getByTestId('roundtable-research-panel')).toBeTruthy();
  expect(view.getByText(/\[1\] Pro evidence — https:\/\/pro\.example\/a/)).toBeTruthy();
  expect(view.getByText(/\[1\] Con evidence — https:\/\/con\.example\/b/)).toBeTruthy();
  expect(view.getByTestId('roundtable-thinking-status-0').props.children).toMatch(/Thinking: on for this role/);
  expect(view.queryByTestId('roundtable-thinking-status-1')).toBeNull();
  view.unmount();
}, 30000);

it('marks a requested thinking setting as unsupported in the transcript instead of claiming it ran', async () => {
  mockCapability = 'unsupported';
  const { rtl, view } = mount();
  rtl.fireEvent.press(view.getByTestId('roundtable-format-debate'));
  rtl.fireEvent.press(view.getByTestId('roundtable-thinking-pro-high'));
  rtl.fireEvent.press(view.getByTestId('roundtable-rounds-decrement'));
  rtl.fireEvent.press(view.getByTestId('roundtable-rounds-decrement'));
  rtl.fireEvent.changeText(view.getByTestId('roundtable-topic'), 'Should cities ban cars?');
  rtl.fireEvent.press(view.getByTestId('roundtable-start'));
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-thinking-status-0')).toBeTruthy(), { timeout: 8000 });
  expect(view.getByTestId('roundtable-thinking-status-0').props.children).toMatch(/not supported/);
  view.unmount();
}, 30000);

it('reruns preserving the original, then archives, restores and deletes only after confirmation', async () => {
  try {
    const { rtl, view, useRoundtables } = mount();
    const { Alert } = require('react-native');
    const alertSpy = jest.spyOn(Alert, 'alert');
    rtl.fireEvent.press(view.getByTestId('roundtable-format-debate'));
    rtl.fireEvent.press(view.getByTestId('roundtable-rounds-decrement'));
    rtl.fireEvent.press(view.getByTestId('roundtable-rounds-decrement'));
    rtl.fireEvent.changeText(view.getByTestId('roundtable-topic'), 'Should cities ban cars?');
    rtl.fireEvent.press(view.getByTestId('roundtable-start'));
    await rtl.waitFor(() => expect(view.getByText(/Verdict: Pro/)).toBeTruthy(), { timeout: 8000 });
    const original = useRoundtables.getState().sessions[0];
    const snapshot = JSON.stringify(original);

    rtl.fireEvent.press(view.getByTestId('roundtable-rerun'));
    await rtl.waitFor(() => {
      const state = useRoundtables.getState();
      expect(state.sessions).toHaveLength(2);
      expect(state.sessions[0].status).toBe('done');
    }, { timeout: 8000 });
    const rerun = useRoundtables.getState().sessions[0];
    expect(rerun.id).not.toBe(original.id);
    expect(rerun.sourceSessionId).toBe(original.id);
    expect(JSON.stringify(useRoundtables.getState().sessions.find((s: any) => s.id === original.id))).toBe(snapshot);

    rtl.fireEvent.press(view.getByTestId('roundtable-archive'));
    await rtl.waitFor(() => expect(view.getByTestId('roundtable-setup')).toBeTruthy());
    expect(view.getByTestId('roundtable-retention-policy').props.children).toMatch(/never deleted automatically/);
    expect(useRoundtables.getState().archived.map((s: any) => s.id)).toEqual([rerun.id]);
    expect(useRoundtables.getState().sessions.map((s: any) => s.id)).toEqual([original.id]);
    expect(view.getByTestId('roundtable-archived-toggle')).toBeTruthy();
    rtl.fireEvent.press(view.getByTestId('roundtable-archived-toggle'));
    expect(view.getByTestId(`roundtable-archived-${rerun.id}`)).toBeTruthy();
    rtl.fireEvent.press(view.getByTestId(`roundtable-restore-${rerun.id}`));
    expect(useRoundtables.getState().sessions.map((s: any) => s.id)).toContain(rerun.id);
    expect(useRoundtables.getState().archived.map((s: any) => s.id)).not.toContain(rerun.id);
    expect(view.getByTestId(`roundtable-saved-${rerun.id}`)).toBeTruthy();

    alertSpy.mockClear();
    rtl.fireEvent.press(view.getByTestId(`roundtable-delete-${rerun.id}`));
    expect(alertSpy).toHaveBeenCalled();
    expect(useRoundtables.getState().sessions.map((s: any) => s.id)).toContain(rerun.id);
    const buttons = alertSpy.mock.calls.at(-1)?.[2] as Array<{ text?: string; onPress?: () => void }>;
    expect(buttons.some((button) => button.text === 'Cancel')).toBe(true);
    rtl.act(() => { buttons.find((button) => button.text === 'Delete')?.onPress?.(); });
    expect(useRoundtables.getState().sessions.map((s: any) => s.id)).not.toContain(rerun.id);
    expect(useRoundtables.getState().sessions.map((s: any) => s.id)).toContain(original.id);
    view.unmount();
  } finally {
    jest.restoreAllMocks();
  }
}, 30000);
