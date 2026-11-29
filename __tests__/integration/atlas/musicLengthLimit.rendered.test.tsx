/**
 * The Length slider offers a phone only what it can make: a track is mixed in 32-bit floats and saved in two more copies, so a phone with
 * little memory is offered shorter tracks and a long choice made earlier is brought down to what it can do.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

const GB = 1024 ** 3;
function open(totalMemory: number) {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(require('../../../src/services/hardware').hardwareService, 'getDeviceInfo').mockResolvedValue({ totalMemory } as any);
  const { instrumentalPlayer } = require('../../../src/music/backgroundPlayer');
  jest.spyOn(instrumentalPlayer, 'play').mockResolvedValue(undefined);
  return { rtl, view: rtl.render(require('react').createElement(require('../../../src/screens/MusicStudioScreen').MusicStudioScreen)) };
}

it('offers up to 10 minutes on a phone with plenty of memory and 2.5 minutes on one with 2 GB', async () => {
  const roomy = open(8 * GB);
  await roomy.rtl.waitFor(() => expect(roomy.view.getByTestId('music-length-slider').props.maximumValue).toBe(10));
  roomy.view.unmount();
  const small = open(2 * GB);
  await small.rtl.waitFor(() => expect(small.view.getByTestId('music-length-slider').props.maximumValue).toBe(2.5));
  expect(small.view.getByTestId('music-length-slider').props.minimumValue).toBe(0.5);
});

it('knows the limit for each amount of memory, and a phone that does not say gets the normal one', () => {
  const { maxTrackSecondsFor, MAX_TRACK_SECONDS } = require('../../../src/music/composition');
  expect([1, 2.9, 3, 4.9, 5, 6.9, 7, 12].map((gb) => maxTrackSecondsFor(gb * GB))).toEqual([150, 150, 300, 300, 450, 450, 600, 600]);
  expect(maxTrackSecondsFor(undefined)).toBe(MAX_TRACK_SECONDS);
  expect(maxTrackSecondsFor(0)).toBe(MAX_TRACK_SECONDS);
});
