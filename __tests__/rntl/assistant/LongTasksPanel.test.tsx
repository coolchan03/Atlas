import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { LongTasksPanel, lastUserMessageText } from '../../../src/assistant/LongTasksPanel';
import { useBookRuns } from '../../../src/book/bookRun';
import { useLongRuns } from '../../../src/longrun/store';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));

beforeEach(() => {
  mockNavigate.mockClear();
  useBookRuns.setState({ runs: [] } as never);
  useLongRuns.setState({ jobs: [] } as never);
});

describe('LongTasksPanel', () => {
  it('offers book, long run, overnight and task actions in every mode', () => {
    const onNavigate = jest.fn();
    const view = render(<LongTasksPanel starter="Summarize every file" onNavigate={onNavigate} />);
    expect(view.getByText(/work in every mode/)).toBeTruthy();
    fireEvent.press(view.getByTestId('long-task-book'));
    expect(mockNavigate).toHaveBeenCalledWith('Schedule', undefined);
    fireEvent.press(view.getByTestId('long-task-long-run'));
    expect(mockNavigate).toHaveBeenCalledWith('LongRun', { starter: 'Summarize every file' });
    fireEvent.press(view.getByTestId('long-task-overnight'));
    expect(mockNavigate).toHaveBeenCalledWith('Schedule', undefined);
    fireEvent.press(view.getByTestId('long-task-tasks'));
    expect(mockNavigate).toHaveBeenCalledWith('TaskCenter', undefined);
    expect(onNavigate).toHaveBeenCalled();
  });

  it('shows live book and long-run status with pause or carry on', () => {
    useBookRuns.setState({ runs: [{ id: 'b1', projectId: 'p1', title: 'Novel', premise: 'x', status: 'running', stage: 0, unit: 0, chapters: [], texts: {}, createdAt: 1 }] } as never);
    useLongRuns.setState({ jobs: [{
      id: 'l1', instruction: 'Summarize all', units: [{ id: 'u1', name: 'a.pdf', path: 'p', chars: 1 }], results: {},
      posted: [], status: 'paused', conversationId: 'c', progressMessageId: 'm', startedAt: 1,
    }] } as never);
    const view = render(<LongTasksPanel compact />);
    expect(view.getByText(/Novel: Writing/)).toBeTruthy();
    expect(view.getByText(/Paused: 0 of 1 documents/)).toBeTruthy();
    expect(view.getByTestId('long-task-book-pause-b1')).toBeTruthy();
    expect(view.getByTestId('long-task-longrun-resume-l1')).toBeTruthy();
  });

  it('uses the last user message as the long-run starter', () => {
    const text = lastUserMessageText({ messages: [{ role: 'user', content: 'first' }, { role: 'assistant', content: 'answer' }, { role: 'user', content: '  latest request  ' }] });
    expect(text).toBe('latest request');
    expect(lastUserMessageText(null)).toBe('');
  });
});
