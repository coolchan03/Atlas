/** In-app Help: short guides for the main features, with links to the matching screens. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

describe('HelpScreen', () => {
  it('shows the main guides and opens the MCP and self-check screens', async () => {
    installNativeBoundary({ fs: true });
    const { render, fireEvent, waitFor } = requireRTL();
    const React = require('react');
    const { HelpScreen } = require('../../../src/screens/HelpScreen');
    const screen = render(React.createElement(HelpScreen));
    expect(screen.getByTestId('help-screen')).toBeTruthy();
    expect(screen.getByTestId('help-build-provenance')).toBeTruthy();
    for (const id of ['shelly', 'start', 'chats', 'agent', 'coding', 'teams', 'browser', 'books', 'features', 'skills', 'mcp', 'backup', 'privacy', 'help']) expect(screen.getByTestId(`help-${id}`)).toBeTruthy();
    expect(screen.getByText(/Incognito/)).toBeTruthy();
    expect(screen.getByTestId('help-concepts')).toHaveTextContent(/does not add new abilities/);
    expect(screen.getByTestId('help-skills')).toHaveTextContent(/changes how the model thinks or writes/);
    for (const [testID, screenName] of [
      ['help-open-skills', 'Skills'],
      ['help-open-mcp', 'McpServers'],
      ['help-open-browser', 'Browser'],
      ['help-open-teams', 'Teams'],
      ['help-open-books', 'Schedule'],
      ['help-open-features', 'QualityChecklist'],
      ['help-open-help', 'SelfCheck'],
    ]) {
      mockNavigate.mockClear();
      fireEvent.press(screen.getByTestId(testID));
      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(screenName));
    }
    fireEvent.press(screen.getByTestId('help-about'));
    expect(mockNavigate).toHaveBeenCalledWith('About');
  });

  it('hides a link when this build cannot open that screen', () => {
    installNativeBoundary({ fs: true });
    const { Platform } = require('react-native');
    const old = Platform.OS;
    Platform.OS = 'web';
    try {
      const { render } = requireRTL();
      const React = require('react');
      const { HelpScreen } = require('../../../src/screens/HelpScreen');
      const screen = render(React.createElement(HelpScreen));
      expect(screen.queryByTestId('help-open-browser')).toBeNull();
      expect(screen.getByTestId('help-open-skills')).toBeTruthy();
    } finally {
      Platform.OS = old;
    }
  });
});
