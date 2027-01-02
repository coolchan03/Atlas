import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ShellTopBar } from '../../../src/shell/ShellTopBar';
import { EmergencyShortcut } from '../../../src/shell/EmergencyShortcut';
import { useAgentStore } from '../../../src/stores/agentStore';

describe('shell chrome', () => {
  it('top bar shows the place and the emergency shortcut, and does not show the active agent on every page', () => {
    const atlas = useAgentStore.getState().agents.find((a) => a.name === 'Atlas');
    useAgentStore.setState({ activeAgentId: atlas?.id ?? null });
    const view = render(<ShellTopBar title="Garden plan" />);
    expect(view.getByText('Garden plan')).toBeTruthy();
    if (atlas) expect(view.queryByText('Atlas')).toBeNull();
    expect(view.getByLabelText('Emergency: open Atlas')).toBeTruthy();
  });

  it('top bar shows a subtitle only when the page asks for one', () => {
    useAgentStore.setState({ activeAgentId: 'coder' });
    const view = render(<ShellTopBar title="Chats" subtitle="12 chats" />);
    expect(view.getByText('12 chats')).toBeTruthy();
    expect(view.queryByText('Coder')).toBeNull();
  });

  it('top bar can leave the shortcut out on the emergency page itself', () => {
    const view = render(<ShellTopBar emergency={false} />);
    expect(view.queryByTestId('emergency-shortcut')).toBeNull();
    expect(view.getByText('Atlantis')).toBeTruthy();
  });

  it('the shortcut opens the emergency agent in one tap', () => {
    const onPress = jest.fn();
    const view = render(<EmergencyShortcut variant="row" onPress={onPress} />);
    fireEvent.press(view.getByText('Emergency'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('top bar title long press is a button with a screen reader action', () => {
    const onLongPress = jest.fn();
    const view = render(
      <ShellTopBar
        brand
        title="Chats"
        onTitleLongPress={onLongPress}
        titleLongPressHint="Opens or closes locked chats"
      />,
    );
    const title = view.getByRole('button', { name: 'Chats' });
    expect(title.props.accessibilityHint).toBe('Opens or closes locked chats');
    expect(title.props.accessibilityActions).toEqual([
      { name: 'longpress', label: 'Opens or closes locked chats' },
    ]);

    // A different screen-reader action must not run the long press.
    fireEvent(title, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    expect(onLongPress).not.toHaveBeenCalled();

    fireEvent(title, 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
    expect(onLongPress).toHaveBeenCalledTimes(1);

    fireEvent(title, 'longPress');
    expect(onLongPress).toHaveBeenCalledTimes(2);
  });

  it('non-brand top bar title supports the long press action and gives a default hint', () => {
    const onLongPress = jest.fn();
    const view = render(<ShellTopBar title="Garden plan" onTitleLongPress={onLongPress} />);
    const title = view.getByRole('button', { name: 'Garden plan' });
    expect(title.props.accessibilityHint).toBe('Shows more options');
    fireEvent(title, 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it('a plain top bar title is not a button when it has no long press handler', () => {
    const view = render(<ShellTopBar title="Settings" />);
    expect(view.queryByRole('button', { name: 'Settings' })).toBeNull();
  });
});
