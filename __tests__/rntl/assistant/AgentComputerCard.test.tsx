/** Agent mode on Windows: the Computer access card turns screen control on and opens Coding rules for shell settings. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));
jest.mock('../../../src/windowsHost/host', () => ({ desktopExtrasAvailable: () => true }));
jest.mock('../../../src/services/tools/shellTool', () => ({ shellAvailable: () => true }));

describe('AgentComputerCard', () => {
  it('turns screen control on and opens Coding rules for command modes and folders', () => {
    installNativeBoundary({ fs: true });
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { AgentComputerCard } = require('../../../src/assistant/AgentComputerCard');
    const { useDesktopSettings } = require('../../../src/windowsHost/desktopSettings');
    const { useShellPolicy } = require('../../../src/services/tools/shellPolicy');
    useDesktopSettings.setState({ screenControl: false });
    useShellPolicy.setState({ mode: 'ask' });
    const screen = render(React.createElement(AgentComputerCard));
    expect(screen.getByTestId('agent-computer-card')).toBeTruthy();
    expect(screen.getByText(/Screen control/)).toBeTruthy();
    expect(screen.getByText(/Ask before each command/)).toBeTruthy();
    fireEvent(screen.getByTestId('agent-screen-control-switch'), 'valueChange', true);
    expect(useDesktopSettings.getState().screenControl).toBe(true);
    fireEvent.press(screen.getByTestId('agent-computer-settings'));
    expect(mockNavigate).toHaveBeenCalledWith('CodingRules');
  });
});
