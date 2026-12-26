/** S2-04: the ChatScreen header's Shelly follows real live run progress through useCharacterDirector. */
import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { useCharacterDirector } from '../../../src/characters/characterDirector';
import { beginRun, setPhase, endRun, useLiveProgress } from '../../../src/services/progress/liveProgress';

const Probe: React.FC<{ chatId: string }> = ({ chatId }) => {
  const director = useCharacterDirector(chatId);
  return <Text testID="director-state">{`${director.event ?? 'none'}|${director.state ?? 'none'}`}</Text>;
};

beforeEach(() => {
  useLiveProgress.setState({ runs: {} });
});

describe('useCharacterDirector with live progress', () => {
  it('shows reading, then writing and coding from the live phase, then done when the run finishes', () => {
    jest.useFakeTimers();
    try {
      const view = render(<Probe chatId="chat-director" />);
      expect(view.getByTestId('director-state').props.children).toBe('none|none');

      act(() => { beginRun('chat-director', 'Reading your message'); });
      expect(view.getByTestId('director-state').props.children).toBe('tool:read|reading');

      act(() => { setPhase('chat-director', 'Writing the answer'); });
      expect(view.getByTestId('director-state').props.children).toBe('tool:write|writing');

      act(() => { setPhase('chat-director', 'Coding and testing'); });
      expect(view.getByTestId('director-state').props.children).toBe('coding|coding');

      act(() => { endRun('chat-director'); });
      expect(view.getByTestId('director-state').props.children).toBe('coding|coding');
      act(() => { jest.advanceTimersByTime(300); });
      expect(view.getByTestId('director-state').props.children).toBe('completed|done');
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows a failure state when the run failed', () => {
    const view = render(<Probe chatId="chat-fail" />);
    act(() => {
      beginRun('chat-fail', 'Running tests');
      endRun('chat-fail', { stopped: 'The model failed to answer.' });
    });
    expect(view.getByTestId('director-state').props.children).toBe('failed|error');
  });

  it('holds a lower-priority state for the debounce time before showing it', () => {
    jest.useFakeTimers();
    try {
      const view = render(<Probe chatId="chat-hold" />);
      act(() => { beginRun('chat-hold', 'Coding and testing'); });
      expect(view.getByTestId('director-state').props.children).toBe('coding|coding');
      act(() => { setPhase('chat-hold', 'Writing the answer'); });
      expect(view.getByTestId('director-state').props.children).toBe('coding|coding');
      act(() => { jest.advanceTimersByTime(300); });
      expect(view.getByTestId('director-state').props.children).toBe('tool:write|writing');
    } finally {
      jest.useRealTimers();
    }
  });
});
