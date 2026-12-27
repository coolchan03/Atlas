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
  afterEach(() => { require('react-native').Platform.OS = 'ios'; jest.restoreAllMocks(); });

  it('turns screen control on and opens Coding rules for command modes and folders', () => {
    installNativeBoundary({ fs: true });
    require('react-native').Platform.OS = 'windows';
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

  it('on Android, explains the app-control limit and offers the share sheet without claiming a send', async () => {
    installNativeBoundary({ fs: true });
    const { Platform, Share } = require('react-native');
    Platform.OS = 'android';
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as any);
    const { render, fireEvent, act } = requireRTL();
    const React = require('react');
    const { AgentComputerCard } = require('../../../src/assistant/AgentComputerCard');
    const screen = render(React.createElement(AgentComputerCard, { text: 'Send this to WhatsApp: hello there' }));
    expect(screen.getByTestId('agent-android-scope')).toBeTruthy();
    expect(screen.getByTestId('agent-handoff-note')).toHaveTextContent(/cannot send into another app/i);
    expect(screen.getByTestId('agent-handoff-note')).toHaveTextContent(/Nothing is sent until you confirm/i);
    await act(async () => { fireEvent.press(screen.getByTestId('agent-handoff-share')); await Promise.resolve(); });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('hello there') }));
    expect(screen.getByTestId('agent-handoff-result')).toHaveTextContent(/share sheet was opened/i);
    expect(screen.getByTestId('agent-handoff-result')).not.toHaveTextContent(/sent successfully/i);
  });
});
