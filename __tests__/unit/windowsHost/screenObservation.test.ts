/** Screen observations carry display identity, DPI context and origin so mixed-DPI points are not guessed. */
import { describeLook } from '../../../src/windowsHost/screenTools';

const look = {
  window: 'Ledger', screen: { x: -3840, y: -1080, w: 3840, h: 2160 }, elements: [], windows: [], observationId: 'obs-9',
  image: { path: '/atlas/screens/shot.png', width: 1728, height: 972, scale: 0.75, displayId: 2, displayPhysical: { x: -2880, y: -180, w: 2304, h: 1296 }, origin: { x: -2880, y: -180 }, scaleFactor: 1.5, dpi: 144 },
  display: { id: 2, physical: { x: -2880, y: -180, w: 2304, h: 1296 }, origin: { x: -2880, y: -180 }, captureScale: 0.75, scaleFactor: 1.5, dpi: 144 },
};

it('names the measured display, physical bounds, DPI, scale and origin in the look result', () => {
  const text = describeLook(look);
  expect(text).toContain('Observation id: obs-9.');
  expect(text).toContain('Measured display 2: 2304 by 1296 physical pixels at -2880,-180, scale 1.5x (144 DPI), screenshot stored at 75%.');
  expect(text).toContain('Points must lie in this display; look again after the screen layout changes.');
  expect(text).toContain('Measurement: Display 2, 144 DPI, scale 1.5x; origin -2880,-180.');
  expect(text).toContain('then add -2880,-180 for screen x,y');
});

it('keeps the fallback wording when an old capture has no display metadata', () => {
  const text = describeLook({ ...look, display: undefined, image: { path: '/atlas/screens/old.png', width: 1920, height: 1080, origin: { x: 0, y: 0 } } });
  expect(text).toContain('Screen x,y = point x,y in the picture plus 0,0.');
  expect(text).not.toContain('Measured display');
});
