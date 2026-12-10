/** A role started from the tool registry shows its status on the card under the tool call, and the same status comes back to the model. */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { executeToolCall } from '../../../src/services/tools/handlers';
import { RoleStatusCard } from '../../../src/roles/RoleStatusCard';
import { useRoleRunState } from '../../../src/roles/roleStore';
import { resetStores } from '../../utils/testHelpers';

// The model is the only fake: the role runs its step through the real chat tool loop.
jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');
jest.mock('../../../src/services/activeModelService');

const { llmService } = require('../../../src/services/llm');
const { liteRTService } = require('../../../src/services/litert');

jest.mock('../../../src/stores', () => {
  const { useChatStore: realChatStore } = jest.requireActual('../../../src/stores/chatStore');
  const { useAppStore: realAppStore } = jest.requireActual('../../../src/stores/appStore');
  return {
    useChatStore: realChatStore,
    useAppStore: realAppStore,
    useRemoteServerStore: { getState: () => ({ activeServerId: null, activeRemoteTextModelId: null }) },
  };
});

beforeEach(() => {
  resetStores();
  jest.clearAllMocks();
  liteRTService.isModelLoaded.mockReturnValue(false);
  llmService.isModelLoaded.mockReturnValue(true);
  llmService.stopGeneration.mockResolvedValue(undefined);
  useRoleRunState.setState({ state: null });
});

test('start a role from the tool, see its status on the card, and stop it', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: 'Notes summarised.', toolCalls: [] })
    .mockResolvedValue({ fullResponse: 'APPROVED', toolCalls: [] });
  const screen = render(<RoleStatusCard />);
  expect(screen.queryByTestId('role-status')).toBeNull();

  const start = await act(() =>
    executeToolCall({ name: 'start_role', arguments: { role: 'Notes helper', tasks: 'Summarise the notes' } }),
  );
  expect(start.error).toBeUndefined();
  expect(start.content).toMatch(/Role Notes helper: not running\./);

  expect(screen.getByText('Role Notes helper: not running.')).toBeTruthy();
  expect(screen.getByText('- t1 [done] Summarise the notes')).toBeTruthy();
  expect(screen.getByText('  Result: Notes summarised.')).toBeTruthy();

  await act(() => executeToolCall({ name: 'stop_role', arguments: {} }));
  expect(screen.getByText('Why it stopped: Stopped by the person.')).toBeTruthy();
});

test('a role with no tasks is refused and nothing starts', async () => {
  const result = await act(() => executeToolCall({ name: 'start_role', arguments: { tasks: '  ' } }));
  expect(result.error).toMatch(/tasks/);
  expect(useRoleRunState.getState().state).toBeNull();
});
