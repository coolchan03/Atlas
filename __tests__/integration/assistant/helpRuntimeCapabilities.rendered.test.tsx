/** Help renders the runtime capability panel (final candidate audit L29). */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

describe('Help runtime capabilities', () => {
  it('shows each local capability with a plain status', () => {
    installNativeBoundary({ fs: true });
    const { render } = requireRTL();
    const React = require('react');
    const { HelpScreen } = require('../../../src/screens/HelpScreen');
    const screen = render(React.createElement(HelpScreen));
    expect(screen.getByTestId('runtime-capability-panel')).toBeTruthy();
    expect(screen.getByTestId('runtime-capability-chat')).toBeTruthy();
    expect(screen.getByTestId('runtime-capability-browser')).toBeTruthy();
    expect(screen.getByTestId('runtime-capability-android-apps')).toHaveTextContent(/Unsupported/);
    expect(screen.getByTestId('runtime-capability-work-recovery')).toHaveTextContent(/Available/);
  });
});
