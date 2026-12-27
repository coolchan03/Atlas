/** S2-02 rendered: Android Agent Mode screen, phone and wide layouts, TalkBack labels, 48dp controls, Stop/Resume. */
import React from 'react';
import { AppState, NativeModules, Platform, StyleSheet } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { pauseLongRun, resumeLongRun } from '../../../src/longrun/service';
import { useLongRuns } from '../../../src/longrun/store';
import type { LongJob } from '../../../src/longrun/types';
import { agentActivity } from '../../../src/services/agentActivity';
import { workJobRecordFrom } from '../../../src/platform/androidWorkJob';
import { useAppStore } from '../../../src/stores/appStore';

let mockTwoPane = false;
jest.mock('../../../src/hooks/useLayoutClass', () => ({
  ...jest.requireActual('../../../src/hooks/useLayoutClass'),
  useLayoutClass: () => jest.requireActual('../../../src/hooks/useLayoutClass').layoutInfoFor(mockTwoPane ? 1280 : 412, 800),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));
jest.mock('../../../src/longrun/service', () => ({ pauseLongRun: jest.fn(), resumeLongRun: jest.fn() }));

import { AndroidAgentModeScreen } from '../../../src/agentMode/AndroidAgentModeScreen';

const pauseMock = pauseLongRun as jest.Mock;
const resumeMock = resumeLongRun as jest.Mock;
const device = NativeModules as { AtlasDevice?: Record<string, jest.Mock> | undefined };

const job = (over: Partial<LongJob> = {}): LongJob => ({
  id: 'lr-1', instruction: 'Summarize every policy document', status: 'running',
  units: [
    { id: 'u0', name: 'policy-a.pdf', path: '/tmp/a', chars: 10 },
    { id: 'u1', name: 'policy-b.pdf', path: '/tmp/b', chars: 10 },
  ],
  results: { u0: { summary: 'Covered' } }, posted: [], conversationId: 'chat-1', progressMessageId: 'msg-1', startedAt: 100,
  ...over,
});

const nativeEnv = (over: Record<string, unknown> = {}) => JSON.stringify({
  online: true, batterySaver: false, deviceIdle: false, screenOn: true, notifications: true, ...over,
});

const flatStyle = (node: { props: { style?: unknown } }): Record<string, unknown> =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;

describe('AndroidAgentModeScreen', () => {
  const originalOS = Platform.OS;
  const originalState = AppState.currentState;
  let previousDevice: unknown;

  beforeEach(() => {
    jest.clearAllMocks();
    previousDevice = device.AtlasDevice;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
    useLongRuns.setState({ jobs: [] });
    useAppStore.setState({ activeModelId: 'gate-test-model' });
    agentActivity.stop(0);
    mockTwoPane = false;
  });

  afterEach(() => {
    if (previousDevice === undefined) delete device.AtlasDevice;
    else device.AtlasDevice = previousDevice as Record<string, jest.Mock>;
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    Object.defineProperty(AppState, 'currentState', { value: originalState, configurable: true });
    jest.restoreAllMocks();
  });

  it('shows the Android scope, phone status, notices, Windows-only limits and no cross-app control', async () => {
    device.AtlasDevice = {
      notificationsEnabled: jest.fn().mockResolvedValue(false),
      agentEnvironment: jest.fn().mockResolvedValue(nativeEnv({ online: false, batterySaver: true, deviceIdle: false, screenOn: false, notifications: false })),
      readWorkJob: jest.fn().mockResolvedValue(null),
    };
    const view = render(<AndroidAgentModeScreen />);
    expect(view.getByText('Android Agent Mode')).toBeTruthy();
    await waitFor(() => expect(view.getByTestId('android-agent-env-network')).toBeTruthy());
    expect(view.getByText('Offline or airplane mode')).toBeTruthy();
    expect(view.getByText('Off. The notice cannot show Stop; use Stop here.')).toBeTruthy();
    expect(view.getByText('On')).toBeTruthy();
    expect(view.getByText('Off')).toBeTruthy();
    expect(view.getAllByTestId(/^android-agent-notice-/).length).toBeGreaterThanOrEqual(3);
    expect(view.getByTestId('android-agent-cross-app-limit').props.children).toMatch(/cannot control other installed apps/i);
    expect(view.getByTestId('android-agent-windows-only').props.children).toBeTruthy();
    expect(view.getByText('Windows-only controls')).toBeTruthy();
    expect(view.getByText('Screen control on the Windows desktop')).toBeTruthy();
    expect(view.getByText('What Android can stop')).toBeTruthy();
    expect(view.getByTestId('android-agent-jobs-empty')).toBeTruthy();
    expect(view.queryByText(/^Control other installed apps$/)).toBeNull();
    const refresh = view.getByTestId('android-agent-refresh');
    expect(refresh.props.accessibilityLabel).toBe('Refresh phone status');
    expect(flatStyle(refresh).minHeight).toBeGreaterThanOrEqual(48);
  });

  it('shows a running job with checkpoints, Stop and a 48dp TalkBack control', async () => {
    device.AtlasDevice = {
      notificationsEnabled: jest.fn().mockResolvedValue(true),
      agentEnvironment: jest.fn().mockResolvedValue(nativeEnv()),
      readWorkJob: jest.fn().mockResolvedValue(null),
    };
    useLongRuns.setState({ jobs: [job({ activity: 'Reading policy-b.pdf' })] });
    const view = render(<AndroidAgentModeScreen />);
    await waitFor(() => expect(view.getByTestId('android-agent-job-lr-1')).toBeTruthy());
    expect(view.getByTestId('android-agent-job-status-lr-1').props.children).toBe('Running');
    expect(view.getByTestId('android-agent-job-progress-lr-1').props.children).toContain('1 of 2 documents done');
    expect(view.getByText('Done: policy-a.pdf')).toBeTruthy();
    expect(view.getByTestId('android-agent-foreground-lr-1').props.children).toMatch(/progress notice with Stop/);
    const stop = view.getByTestId('android-agent-stop-lr-1');
    expect(stop.props.accessibilityLabel).toBe('Stop Summarize every policy document after the current document');
    expect(flatStyle(stop).minHeight).toBeGreaterThanOrEqual(48);
    fireEvent.press(stop);
    expect(pauseMock).toHaveBeenCalledWith('lr-1');
    expect(agentActivity.isStopped()).toBe(true);
    await waitFor(() => expect(view.getByTestId('android-agent-message-lr-1').props.children).toMatch(/Stopping after the current document/));
  });

  it('holds Resume of an interrupted job until the review box is checked, then resumes', async () => {
    const paused = job({ status: 'paused', note: 'Paused when the app was closed. Tap Resume to carry on.' });
    const record = { ...workJobRecordFrom({ ...paused, status: 'running' }, 500), status: 'interrupted' as const, note: 'Inference stopped.' };
    device.AtlasDevice = {
      notificationsEnabled: jest.fn().mockResolvedValue(true),
      agentEnvironment: jest.fn().mockResolvedValue(nativeEnv()),
      readWorkJob: jest.fn().mockResolvedValue(JSON.stringify(record)),
    };
    useLongRuns.setState({ jobs: [paused] });
    const view = render(<AndroidAgentModeScreen />);
    await waitFor(() => expect(view.getByTestId('android-agent-resume-lr-1')).toBeTruthy());
    const resume = view.getByTestId('android-agent-resume-lr-1');
    expect(resume.props.accessibilityState.disabled).toBe(true);
    expect(view.getByTestId('android-agent-resume-reason-lr-1').props.children).toMatch(/external action/i);
    const review = view.getByTestId('android-agent-review-lr-1');
    expect(review.props.accessibilityRole).toBe('checkbox');
    expect(review.props.accessibilityState.checked).toBe(false);
    expect(flatStyle(review).minHeight).toBeGreaterThanOrEqual(48);
    fireEvent.press(review);
    expect(view.getByTestId('android-agent-review-lr-1').props.accessibilityState.checked).toBe(true);
    expect(view.getByTestId('android-agent-resume-lr-1').props.accessibilityState.disabled).toBe(false);
    fireEvent.press(view.getByTestId('android-agent-resume-lr-1'));
    await waitFor(() => expect(resumeMock).toHaveBeenCalledWith('lr-1'));
    await waitFor(() => expect(view.getByTestId('android-agent-message-lr-1').props.children).toMatch(/Resuming from the saved checkpoints/));
  });

  it('shows an Android record with no local job without any Resume button, and starts a saved draft', async () => {
    const orphan = { ...workJobRecordFrom(job({ id: 'lr-gone' }), 900), status: 'interrupted' as const, note: 'Inference stopped.' };
    device.AtlasDevice = {
      notificationsEnabled: jest.fn().mockResolvedValue(true),
      agentEnvironment: jest.fn().mockResolvedValue(nativeEnv()),
      readWorkJob: jest.fn().mockResolvedValue(JSON.stringify(orphan)),
    };
    const view = render(<AndroidAgentModeScreen />);
    await waitFor(() => expect(view.getByTestId('android-agent-native-record')).toBeTruthy());
    expect(view.getByTestId('android-agent-native-record-status').props.children).toMatch(/interrupted/);
    expect(view.getByText(/nothing will run from it again/)).toBeTruthy();
    expect(view.queryByTestId('android-agent-resume-lr-gone')).toBeNull();
    view.unmount();

    useLongRuns.setState({ jobs: [job({ savedDraft: true, status: 'paused', units: [], results: {} })] });
    (device.AtlasDevice as Record<string, jest.Mock>).readWorkJob = jest.fn().mockResolvedValue(null);
    const draftView = render(<AndroidAgentModeScreen />);
    await waitFor(() => expect(draftView.getByTestId('android-agent-resume-lr-1')).toBeTruthy());
    expect(draftView.getByText('Start saved draft')).toBeTruthy();
    fireEvent.press(draftView.getByTestId('android-agent-resume-lr-1'));
    await waitFor(() => expect(resumeMock).toHaveBeenCalledWith('lr-1'));
  });

  it('uses two columns on an unfolded or tablet screen and one column on a phone', async () => {
    device.AtlasDevice = {
      notificationsEnabled: jest.fn().mockResolvedValue(true),
      agentEnvironment: jest.fn().mockResolvedValue(nativeEnv()),
      readWorkJob: jest.fn().mockResolvedValue(null),
    };
    mockTwoPane = true;
    const wide = render(<AndroidAgentModeScreen />);
    expect(wide.getByTestId('android-agent-two-pane')).toBeTruthy();
    expect(wide.queryByTestId('android-agent-single-pane')).toBeNull();
    wide.unmount();
    mockTwoPane = false;
    const phone = render(<AndroidAgentModeScreen />);
    expect(phone.getByTestId('android-agent-single-pane')).toBeTruthy();
    expect(phone.queryByTestId('android-agent-two-pane')).toBeNull();
    await waitFor(() => expect(phone.getByTestId('android-agent-status')).toBeTruthy());
  });
});
