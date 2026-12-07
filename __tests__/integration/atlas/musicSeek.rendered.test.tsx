/**
 * Music Studio "Now playing": a seek bar shows where the track is and jumps the playing track to the point the person lets go at. A track
 * with no length (live, white noise) shows "Live" instead of a bar.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('shows a seek bar for a track with a length and jumps to where the person lets go', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { MusicStudioScreen } = require('../../../src/screens/MusicStudioScreen');
  const { instrumentalPlayer, useMusicPlayback } = require('../../../src/music/backgroundPlayer');
  const seek = jest.spyOn(instrumentalPlayer, 'seek').mockImplementation(() => undefined);
  useMusicPlayback.setState({ current: { id: 't1', title: 'Rain Tune', seconds: 120 }, playing: true, paused: false, loading: null, error: null });

  const view = rtl.render(React.createElement(MusicStudioScreen));
  rtl.fireEvent(view.getByTestId('music-seek-slider'), 'slidingComplete', 45);

  expect(seek).toHaveBeenCalledWith(45);
  expect(view.queryByTestId('music-seek-live')).toBeNull();
});

it('says Live, not a bar, for a track with no length', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { MusicStudioScreen } = require('../../../src/screens/MusicStudioScreen');
  const { useMusicPlayback } = require('../../../src/music/backgroundPlayer');
  useMusicPlayback.setState({ current: { id: 'n1', title: 'White noise', seconds: 0 }, playing: true, paused: false, loading: null, error: null });

  const view = rtl.render(React.createElement(MusicStudioScreen));
  expect(view.queryByTestId('music-seek-slider')).toBeNull();
  expect(view.getByTestId('music-seek-live')).toBeTruthy();
});

it('home music widget shows the seek bar and says when the track is looping or live', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { MusicPlayerWidget } = require('../../../src/screens/HomeScreen/MusicPlayerWidget');
  const { useMusicPlayback } = require('../../../src/music/backgroundPlayer');
  const { useMusicLibrary } = require('../../../src/music/library');
  useMusicLibrary.setState({ loop: true });
  useMusicPlayback.setState({ current: { id: 'h1', title: 'Rain', seconds: 90 }, playing: true, paused: false, loading: null, error: null });

  const view = rtl.render(React.createElement(MusicPlayerWidget, { openStudio: jest.fn() }));
  expect(view.getByText('Playing, looping')).toBeTruthy();
  expect(view.getByTestId('music-seek-slider')).toBeTruthy();
});
