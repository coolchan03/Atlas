/** AG-024: Long Run is reachable from Agent and Code modes and points at the shared Work center record. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { LongRunEntryCard } from '../../../src/longrun/LongRunEntryCard';
import { useLongRuns } from '../../../src/longrun/store';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));

beforeEach(() => {
  mockNavigate.mockClear();
  useLongRuns.setState({ jobs: [] });
});

describe('LongRunEntryCard (AG-024)', () => {
  it('opens Long run with the chat starter and links to Work center from Agent mode', () => {
    const view = render(<LongRunEntryCard mode="agent" starter="Summarize every document" />);
    expect(view.getByTestId('longrun-entry-card')).toBeTruthy();
    expect(view.getByTestId('longrun-entry-active').props.children).toMatch(/No long runs yet/);
    expect(view.getAllByText(/shared work record/).length).toBeGreaterThan(0);
    fireEvent.press(view.getByTestId('longrun-entry-open'));
    expect(mockNavigate).toHaveBeenCalledWith('LongRun', { starter: 'Summarize every document' });
    fireEvent.press(view.getByTestId('longrun-entry-work'));
    expect(mockNavigate).toHaveBeenCalledWith('WorkCenter');
  });

  it('shows the same live long-run counts in Code mode and opens Long run without a starter when none is given', () => {
    useLongRuns.setState({
      jobs: [
        { id: 'l1', instruction: 'One', units: [], results: {}, posted: [], status: 'running', conversationId: '', progressMessageId: '', startedAt: 1 },
        { id: 'l2', instruction: 'Two', units: [], results: {}, posted: [], status: 'paused', conversationId: '', progressMessageId: '', startedAt: 2 },
        { id: 'l3', instruction: 'Three', units: [], results: {}, posted: [], status: 'done', conversationId: '', progressMessageId: '', startedAt: 3 },
      ],
    });
    const view = render(<LongRunEntryCard mode="code" />);
    expect(view.getByTestId('longrun-entry-active').props.children).toBe('1 running · 1 paused · 1 finished · same record in Work center');
    expect(view.getAllByText(/project files/).length).toBeGreaterThan(0);
    fireEvent.press(view.getByTestId('longrun-entry-open'));
    expect(mockNavigate).toHaveBeenCalledWith('LongRun', undefined);
    fireEvent.press(view.getByTestId('longrun-entry-work'));
    expect(mockNavigate).toHaveBeenCalledWith('WorkCenter');
  });
});
