import { renderHook } from '@testing-library/react-native';
import { navigationRef } from '../../../src/utils/navigationRef';
import { useKeyboardShortcuts } from '../../../src/navigation/useKeyboardShortcuts';

jest.mock('../../../src/utils/navigationRef', () => ({
  navigationRef: { isReady: jest.fn(() => true), navigate: jest.fn() },
}));

type Listener = (e: any) => void;

describe('useKeyboardShortcuts', () => {
  const g = globalThis as any;
  let listeners: Listener[];

  beforeEach(() => {
    listeners = [];
    g.addEventListener = (_: string, l: Listener) => listeners.push(l);
    g.removeEventListener = (_: string, l: Listener) => { listeners = listeners.filter((x) => x !== l); };
    (navigationRef.navigate as jest.Mock).mockClear();
  });

  afterEach(() => {
    delete g.addEventListener;
    delete g.removeEventListener;
  });

  const press = (init: Record<string, unknown>) => {
    const event = { preventDefault: jest.fn(), metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...init };
    listeners.forEach((l) => l(event));
    return event;
  };

  it('opens a new chat on Ctrl+N and opens settings on Cmd+,', () => {
    renderHook(() => useKeyboardShortcuts(true));

    const newChat = press({ key: 'n', ctrlKey: true });
    expect(navigationRef.navigate).toHaveBeenLastCalledWith('Chat');
    expect(newChat.preventDefault).toHaveBeenCalled();

    press({ key: ',', metaKey: true });
    expect(navigationRef.navigate).toHaveBeenLastCalledWith('Main', { screen: 'SettingsTab' });
  });

  it('does nothing when disabled or when no shortcut matches', () => {
    renderHook(() => useKeyboardShortcuts(false));
    press({ key: 'n', ctrlKey: true });
    expect(navigationRef.navigate).not.toHaveBeenCalled();
    expect(listeners).toHaveLength(0);
  });
});
