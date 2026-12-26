/** The reusable action gate: it shows missing setup and refuses a blocked press. */
import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ActionAvailability } from '../../../src/platform/dependencyGraph';

const mockAssert = jest.fn<Promise<ActionAvailability>, unknown[]>();
const mockProbe = jest.fn();

jest.mock('../../../src/platform/actionReadiness', () => ({
  ...jest.requireActual('../../../src/platform/actionReadiness'),
  assertActionReady: (...args: unknown[]) => mockAssert(...args),
  useActionProbe: (...args: unknown[]) => mockProbe(...args),
}));

import { ActionGate } from '../../../src/components/ActionGate';

function availability(over: Partial<ActionAvailability> = {}): ActionAvailability {
  return {
    screen: 'Chat', action: 'send-message', target: 'android', declared: true, allowed: true, ready: true,
    status: 'ready', reason: 'Works on this build.', setup: '', dependencies: [], optional: [], ...over,
  };
}

function setup(state: { availability: ActionAvailability; checked: boolean }, onPress = jest.fn()) {
  mockProbe.mockReturnValue(state);
  const view = render(
    <ActionGate screen="Chat" action="send-message" onPress={onPress} testID="chat-gate">
      {(gate) => (
        <TouchableOpacity testID="send" onPress={gate.onPress} accessibilityState={{ disabled: gate.disabled }}>
          <Text>Send</Text>
        </TouchableOpacity>
      )}
    </ActionGate>,
  );
  return { view, onPress };
}

describe('ActionGate', () => {
  beforeEach(() => { jest.clearAllMocks(); });

  it('runs a ready action without an extra probe and shows no setup notice', () => {
    const { view, onPress } = setup({ availability: availability(), checked: true });
    fireEvent.press(view.getByTestId('send'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(mockAssert).not.toHaveBeenCalled();
    expect(view.queryByTestId('chat-gate')).toBeNull();
  });

  it('shows the missing setup prominently when the recursive probe is not ready', async () => {
    const missing = availability({
      ready: false, status: 'needs-setup',
      reason: 'Text model: No text model is loaded.',
      setup: 'Open Models and load a text model, or connect a remote model.',
    });
    const { view, onPress } = setup({ availability: missing, checked: true });
    expect(view.getByText(/No text model is loaded/)).toBeTruthy();
    mockAssert.mockRejectedValueOnce(new Error('Text model: No text model is loaded. Open Models and load a text model.'));
    fireEvent.press(view.getByTestId('send'));
    await waitFor(() => expect(mockAssert).toHaveBeenCalledWith('Chat', 'send-message', 'android'));
    await waitFor(() => expect(view.getByText(/No text model is loaded/)).toBeTruthy());
    expect(onPress).not.toHaveBeenCalled();
  });

  it('refuses a blocked press with the plain reason and does not call the action', async () => {
    mockAssert.mockRejectedValueOnce(new Error('The action "send-message" on "Chat" is not declared in the action manifest.'));
    const blocked = availability({
      declared: false, allowed: false, ready: false, status: 'blocked',
      reason: 'The action "send-message" on "Chat" is not declared in the action manifest.', setup: 'Declare the action first.',
    });
    const { view, onPress } = setup({ availability: blocked, checked: true });
    fireEvent.press(view.getByTestId('send'));
    await waitFor(() => expect(view.getByText(/not declared/)).toBeTruthy());
    expect(onPress).not.toHaveBeenCalled();
  });

  it('runs the action after a live probe succeeds, and respects the disabled prop', async () => {
    const missing = availability({ ready: false, status: 'needs-setup', reason: 'Not checked yet.', setup: '' });
    mockAssert.mockResolvedValueOnce(availability());
    const { view, onPress } = setup({ availability: missing, checked: false });
    fireEvent.press(view.getByTestId('send'));
    await waitFor(() => expect(onPress).toHaveBeenCalledTimes(1));
    view.rerender(
      <ActionGate screen="Chat" action="send-message" onPress={onPress} disabled>
        {(gate) => <TouchableOpacity testID="send" onPress={gate.onPress} />}
      </ActionGate>,
    );
    fireEvent.press(view.getByTestId('send'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
