import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { NavBarSettings } from '../../../src/components/NavBarSettings';
import { useAppStore } from '../../../src/stores/appStore';
import { resolveNavBar, resolveShellNav } from '../../../src/utils/navBar';
import { useShell } from '../../../src/design/useShell';

jest.mock('../../../src/design/useShell', () => ({ useShell: jest.fn() }));
const PHONE = ['chats', 'projects', 'agents', 'tools', 'more'];
const SIDEBAR = ['home', 'chats', 'projects', 'agents', 'artifacts', 'tools', 'tasks', 'settings'];
const shellWith = (destinations: string[]) => (useShell as jest.Mock).mockReturnValue({ destinations });

describe('bar settings', () => {
  beforeEach(() => {
    useAppStore.setState({ settings: { ...useAppStore.getState().settings, navBar: undefined } });
    shellWith(PHONE);
  });

  it('starts from the bar the phone shows, so the first change keeps the rest of it', () => {
    const { getByTestId, getByLabelText } = render(<NavBarSettings />);
    expect(getByTestId('navbar-switch-agents').props.value).toBe(true);
    fireEvent(getByTestId('navbar-switch-tools'), 'valueChange', false); // the bar is full: make room
    fireEvent(getByTestId('navbar-switch-models'), 'valueChange', true);
    const saved = useAppStore.getState().settings.navBar;
    expect(resolveShellNav(saved, PHONE).visible).toEqual(['chats', 'workspace', 'agents', 'more', 'models']);
    const before = resolveNavBar(saved).order.indexOf('models');
    fireEvent.press(getByLabelText('Move Models earlier'));
    expect(resolveNavBar(useAppStore.getState().settings.navBar).order.indexOf('models')).toBe(before - 1);
  });

  it('keeps Settings reachable: off the bar only while More is on it', () => {
    const { getByTestId } = render(<NavBarSettings />);
    expect(getByTestId('navbar-switch-more').props.disabled).toBe(true); // Settings lives in More here
    expect(getByTestId('navbar-switch-compass').props.disabled).toBe(true); // five already
  });

  it('a change on a sidebar keeps its eight destinations', () => {
    shellWith(SIDEBAR);
    const { getByTestId } = render(<NavBarSettings />);
    fireEvent(getByTestId('navbar-switch-tasks'), 'valueChange', false);
    expect(resolveShellNav(useAppStore.getState().settings.navBar, SIDEBAR).visible).toHaveLength(7);
  });

  it('hides labels and resets to the default bar', () => {
    const { getByTestId } = render(<NavBarSettings />);
    fireEvent(getByTestId('navbar-labels'), 'valueChange', false);
    expect(useAppStore.getState().settings.navBar?.labels).toBe(false);
    fireEvent.press(getByTestId('navbar-reset'));
    expect(useAppStore.getState().settings.navBar).toBeUndefined();
  });
});
