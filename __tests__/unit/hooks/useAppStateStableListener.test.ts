import { renderHook, act } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useAppState } from '../../../src/hooks/useAppState';

let handler: ((state: string) => void) | null = null;
const remove = jest.fn();
const addEventListener = jest.fn((_event: string, next: (state: string) => void) => {
  handler = next;
  return { remove };
});
const original = AppState.addEventListener;

describe('useAppState listener stability', () => {
  beforeEach(() => {
    handler = null;
    remove.mockClear();
    addEventListener.mockClear();
    AppState.addEventListener = addEventListener as never;
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  });
  afterEach(() => { AppState.addEventListener = original; });

  it('keeps one listener across renders with new callback objects and calls the latest callback', () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = renderHook(
      ({ onBackground }: { onBackground: () => void }) => useAppState({ onBackground }),
      { initialProps: { onBackground: first } },
    );
    rerender({ onBackground: second });
    expect(addEventListener).toHaveBeenCalledTimes(1);
    act(() => { handler?.('background'); });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
