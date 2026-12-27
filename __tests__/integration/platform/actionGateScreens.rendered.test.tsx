/**
 * Live gate integration with real runtime probes:
 * - A blocked start/resume shows the missing model and does not run.
 * - Once a model is saved in the app store, the same guarded press runs.
 * - Platform labels for A11 show Voicebox on Windows and in-app widgets outside Android.
 */
import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { actionAvailabilityWithContext, buildProbeContext } from '../../../src/platform/actionReadiness';
import { useAppStore } from '../../../src/stores/appStore';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

function JobGateHarness({ onRun }: { onRun: () => void }) {
  const { ActionGate } = require('../../../src/components/ActionGate');
  return (
    <ActionGate screen="AndroidAgentMode" action="start-job" onPress={onRun} testID="start-job-gate">
      {(gate: { onPress: () => void }) => (
        <TouchableOpacity testID="start-job" onPress={gate.onPress}><Text>Start</Text></TouchableOpacity>
      )}
    </ActionGate>
  );
}

describe('action gate with live app state', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useAppStore.setState({ activeModelId: null, loadedTextModelId: null });
  });

  it('refuses a job start without a model, then runs it after a model is loaded', async () => {
    const onRun = jest.fn();
    const view = render(<JobGateHarness onRun={onRun} />);
    await waitFor(() => expect(view.getByText(/No text model is loaded/)).toBeTruthy());
    fireEvent.press(view.getByTestId('start-job'));
    expect(onRun).not.toHaveBeenCalled();

    useAppStore.setState({ activeModelId: 'gate-live-model' });
    fireEvent.press(view.getByTestId('start-job'));
    await waitFor(() => expect(onRun).toHaveBeenCalledTimes(1));
  });

  it('resolves the same action from a prepared context with model and writable storage', async () => {
    useAppStore.setState({ activeModelId: 'gate-context-model' });
    const context = await buildProbeContext('android');
    const missing = actionAvailabilityWithContext('AndroidAgentMode', 'start-job', { ...context, models: { text: false } });
    expect(missing.ready).toBe(false);
    const ready = actionAvailabilityWithContext('AndroidAgentMode', 'start-job', context);
    expect(ready.ready).toBe(true);
  });
});

describe('A11 platform labels in widget and voice screens', () => {
  const host = (globalThis as { atlasHost?: unknown }).atlasHost;

  afterEach(() => {
    if (host === undefined) delete (globalThis as { atlasHost?: unknown }).atlasHost;
    else (globalThis as { atlasHost?: unknown }).atlasHost = host;
  });

  it('keeps in-app widgets on Windows and blocks the home-screen push with a clear reason', async () => {
    (globalThis as { atlasHost?: unknown }).atlasHost = { ext: async () => ({}) };
    const { WidgetDesignerScreen } = require('../../../src/widgets/WidgetDesignerScreen');
    const view = render(<WidgetDesignerScreen />);
    expect(view.getByTestId('widget-screen-scope').props.children).toMatch(/stays inside the app/);
    expect(view.getByTestId('widget-push')).toBeTruthy();
    fireEvent.press(view.getByTestId('widget-push'));
    await waitFor(() => expect(view.getByText(/Home-screen widgets exist only on Android/)).toBeTruthy());
    const { CanvasDesignerScreen } = require('../../../src/widgets/canvas/CanvasDesignerScreen');
    const studio = render(<CanvasDesignerScreen embedded />);
    expect(studio.getByTestId('canvas-in-app-note').props.children).toMatch(/Home-screen placement needs Android/);
    expect(studio.queryByTestId('canvas-placed')).toBeNull();
  });

  it('shows the desktop Voicebox note on Windows and keeps the Android measurement lab off', async () => {
    (globalThis as { atlasHost?: unknown }).atlasHost = {
      ext: async () => ({}), voice: { status: async () => ({ installed: false }) },
    };
    const { VoiceLabScreen } = require('../../../src/screens/VoiceLabScreen');
    const view = render(<VoiceLabScreen />);
    expect(view.getByTestId('voice-lab-voicebox-note').props.children).toMatch(/Voicebox/);
    await waitFor(() => expect(view.getByText(/Voice cloning on Windows uses the desktop Voicebox server/)).toBeTruthy());
    const run = view.getByTestId('voice-lab-run');
    expect(run.props.accessibilityState?.disabled ?? run.props.disabled).toBe(true);
  });
});
