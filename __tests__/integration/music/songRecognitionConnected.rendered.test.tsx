/** Music Studio with a verified catalog installed: shows the opt-in switch, then Listen controls after opt-in. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('offers opt-in controls in Music Studio once a verified offline catalog is installed', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const song = require('../../../src/music/songRecognition');
  const { buildTestCatalog } = require('../../utils/songAudio');
  const installed = await song.installCatalogPackage(JSON.stringify(buildTestCatalog()));
  expect(installed.ok).toBe(true);

  const { MusicStudioScreen } = require('../../../src/screens/MusicStudioScreen');
  const view = rtl.render(React.createElement(MusicStudioScreen));
  await rtl.waitFor(() => expect(view.getByTestId('song-recognition-enabled')).toBeTruthy());
  const status = view.getByTestId('song-recognition-status');
  expect(rtl.within(status).getByText('Song recognition: off')).toBeTruthy();
  expect(view.queryByTestId('song-recognition-listen')).toBeNull();
  expect(view.queryByTestId('song-recognition-ambient')).toBeNull();

  rtl.fireEvent(view.getByTestId('song-recognition-enabled'), 'valueChange', true);
  await rtl.waitFor(() => expect(view.getByText('Song recognition: ready')).toBeTruthy());
  expect(view.getByTestId('song-recognition-listen')).toBeTruthy();
  expect(view.getByTestId('song-recognition-ambient')).toBeTruthy();
  expect(view.getByTestId('song-recognition-message')).toBeTruthy();
});
