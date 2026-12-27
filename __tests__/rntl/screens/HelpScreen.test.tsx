/** In-app Help: short guides for the main features, with links to the matching screens. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

describe('HelpScreen', () => {
  it('shows the main guides and opens the MCP and self-check screens', () => {
    installNativeBoundary({ fs: true });
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { HelpScreen } = require('../../../src/screens/HelpScreen');
    const screen = render(React.createElement(HelpScreen));
    expect(screen.getByTestId('help-screen')).toBeTruthy();
    expect(screen.getByTestId('help-build-provenance')).toBeTruthy();
    for (const id of ['shelly', 'start', 'chats', 'agent', 'coding', 'teams', 'browser', 'books', 'features', 'skills', 'mcp', 'backup', 'privacy', 'help']) expect(screen.getByTestId(`help-${id}`)).toBeTruthy();
    expect(screen.getByText(/Incognito/)).toBeTruthy();
    expect(screen.getByTestId('help-concepts')).toHaveTextContent(/does not add new abilities/);
    expect(screen.getByTestId('help-skills')).toHaveTextContent(/changes how the model thinks or writes/);
    fireEvent.press(screen.getByTestId('help-open-skills'));
    expect(mockNavigate).toHaveBeenCalledWith('Skills');
    fireEvent.press(screen.getByTestId('help-open-mcp'));
    expect(mockNavigate).toHaveBeenCalledWith('McpServers');
    fireEvent.press(screen.getByTestId('help-open-browser'));
    expect(mockNavigate).toHaveBeenCalledWith('Browser');
    fireEvent.press(screen.getByTestId('help-open-teams'));
    expect(mockNavigate).toHaveBeenCalledWith('Teams');
    fireEvent.press(screen.getByTestId('help-open-books'));
    expect(mockNavigate).toHaveBeenCalledWith('Schedule');
    fireEvent.press(screen.getByTestId('help-open-features'));
    expect(mockNavigate).toHaveBeenCalledWith('QualityChecklist');
    fireEvent.press(screen.getByTestId('help-open-help'));
    expect(mockNavigate).toHaveBeenCalledWith('SelfCheck');
    fireEvent.press(screen.getByTestId('help-about'));
    expect(mockNavigate).toHaveBeenCalledWith('About');
  });
});
