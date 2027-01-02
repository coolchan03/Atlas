/** Field calculators and guides: headings for screen readers and live result updates. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('marks each field calculator section as a heading and announces results', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { FieldCalcScreen } = require('../../../src/screens/FieldCalcScreen');
  const view = rtl.render(React.createElement(FieldCalcScreen));

  for (const title of ['Solar panel size', 'Radio line of sight', 'Navigation drift']) {
    expect(view.getByText(title).props.accessibilityRole).toBe('header');
  }
  expect(view.getByTestId('solar-result').props.accessibilityLiveRegion).toBe('polite');
  expect(view.getByTestId('radio-result').props.accessibilityLiveRegion).toBe('polite');
  expect(view.getByTestId('drift-result').props.accessibilityLiveRegion).toBe('polite');
});

it('marks every craft guide title as a heading', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { FieldGuidesScreen } = require('../../../src/screens/FieldGuidesScreen');
  const { CRAFT_GUIDES } = require('../../../src/atlasTools/craftGuides');
  const view = rtl.render(React.createElement(FieldGuidesScreen));

  for (const guide of CRAFT_GUIDES) {
    expect(view.getByText(guide.title).props.accessibilityRole).toBe('header');
  }
});
