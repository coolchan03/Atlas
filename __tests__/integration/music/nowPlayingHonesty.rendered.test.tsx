/** Music Studio Now playing card shows the bundled CC0 catalog as off and offers no listening action before opt-in. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('shows the bundled CC0 catalog as off and offers no listening action before opt-in', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { MusicStudioScreen } = require('../../../src/screens/MusicStudioScreen');
  const view = rtl.render(React.createElement(MusicStudioScreen));
  const status = view.getByTestId('song-recognition-status');
  expect(status).toBeTruthy();
  expect(rtl.within(status).getByText('Song recognition: off')).toBeTruthy();
  expect(rtl.within(status).getByText(/Offline catalog atlas-cc0-catalog-v1, version 1\.0\.0, 5 songs, license CC0 1\.0 Universal/)).toBeTruthy();
  expect(rtl.within(status).getByTestId('song-recognition-enabled')).toBeTruthy();
  expect(rtl.within(status).queryByTestId('song-recognition-listen')).toBeNull();
  expect(rtl.within(status).queryByRole('button')).toBeNull();
});
