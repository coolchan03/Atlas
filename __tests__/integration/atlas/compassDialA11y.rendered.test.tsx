/** Compass dial describes its heading and target bearing for screen readers. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

it('labels the dial with a normalized heading and target bearing', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { CompassDial } = require('../../../src/screens/compass/CompassDial');

  const view = rtl.render(React.createElement(CompassDial, { size: 240, heading: 372, accent: '#f00', target: 405, tilt: null }));
  const dial = view.getByTestId('compass-dial');
  expect(dial.props.accessible).toBe(true);
  expect(dial.props.accessibilityRole).toBe('image');
  expect(dial.props.accessibilityLabel).toBe('Compass dial, heading 12 degrees, target bearing 45 degrees');
});
