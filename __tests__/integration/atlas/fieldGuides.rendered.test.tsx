/**
 * The stitching and knitting guides screen lists every guide and each of its steps. Fakes only the device boundary.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('renders each craft guide and every step of it', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { FieldGuidesScreen } = require('../../../src/screens/FieldGuidesScreen');
  const { CRAFT_GUIDES } = require('../../../src/atlasTools/craftGuides');

  const view = rtl.render(React.createElement(FieldGuidesScreen));
  for (const guide of CRAFT_GUIDES) {
    expect(view.getByTestId(`craft-guide-${guide.id}`)).toBeTruthy();
    expect(view.getByText(guide.title)).toBeTruthy();
    for (const step of guide.steps) expect(view.getByText(step)).toBeTruthy();
  }
});
