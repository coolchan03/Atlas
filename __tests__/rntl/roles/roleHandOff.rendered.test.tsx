/** A task that needs the person waits on the role card. The person types the answer, and the task goes back in line with it. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { RoleStatusCard } from '../../../src/roles/RoleStatusCard';
import { executeToolCall } from '../../../src/services/tools/handlers';
import { useRoleRunState } from '../../../src/roles/roleStore';
import { resetStores } from '../../utils/testHelpers';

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

test('the person answers a waiting question on the role card and the task goes back in line', async () => {
  // First step asks a question and stops. After the answer, the next step finishes and the reviewer approves.
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'q1', name: 'needs_person', arguments: { question: 'Which file?' } }] })
    .mockResolvedValue({ fullResponse: 'APPROVED', toolCalls: [] });
  await executeToolCall({ name: 'start_role', arguments: { role: 'Notes helper', tasks: 'Summarise the notes' } });

  const screen = render(<RoleStatusCard />);
  expect(screen.getByText(/t1 asks: Which file\?/)).toBeTruthy();

  fireEvent.changeText(screen.getByTestId('role-answer-input-t1'), 'notes.txt');
  await act(async () => {
    fireEvent.press(screen.getByTestId('role-answer-send-t1'));
  });

  await waitFor(() => {
    const task = useRoleRunState.getState().state?.queue.tasks[0];
    expect(task?.answer).toBe('notes.txt');
  });
  expect(screen.queryByTestId('role-question-t1')).toBeNull();
});
