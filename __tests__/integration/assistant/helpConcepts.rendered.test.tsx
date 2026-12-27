/** Blueprint W01-18: Help explains how an agent, tool, skill, model, project and mode differ. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

describe('Help concepts section', () => {
  it('explains the core terms with an example and links to Agents', () => {
    installNativeBoundary({ fs: true });
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { HelpScreen } = require('../../../src/screens/HelpScreen');
    const screen = render(React.createElement(HelpScreen));

    expect(screen.getByTestId('help-concepts')).toBeTruthy();
    const body = screen.getByTestId('help-concepts');
    expect(body).toHaveTextContent(/An agent is the helper that answers/);
    expect(body).toHaveTextContent(/A tool is one action/);
    expect(body).toHaveTextContent(/A skill is a set of written instructions/);
    expect(body).toHaveTextContent(/A model is the AI/);
    expect(body).toHaveTextContent(/A project holds chats/);
    expect(body).toHaveTextContent(/A mode sets how work runs/);
    expect(body).toHaveTextContent(/Example:/);
    fireEvent.press(screen.getByTestId('help-open-concepts'));
    expect(mockNavigate).toHaveBeenCalledWith('AgentsTab');
  });
});
