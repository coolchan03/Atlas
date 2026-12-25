/** Music Studio Now playing card must say that offline song recognition is not implemented. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('labels song recognition as not implemented and offers no fake listening action', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { MusicStudioScreen } = require('../../../src/screens/MusicStudioScreen');
  const view = rtl.render(React.createElement(MusicStudioScreen));
  const status = view.getByTestId('song-recognition-status');
  expect(status).toBeTruthy();
  expect(rtl.within(status).getByText('Song recognition: not implemented')).toBeTruthy();
  expect(rtl.within(status).getByText(/licensed offline song catalog/)).toBeTruthy();
  expect(rtl.within(status).queryByRole('button')).toBeNull();
});
