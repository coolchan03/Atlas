/**
 * The field calculators screen shows each result next to its input and asks for a fix when an input is out of range.
 * Fakes only the device boundary.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('shows the navigation drift for the default leg, and the hint when the heading error is out of range', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { FieldCalcScreen } = require('../../../src/screens/FieldCalcScreen');

  const view = rtl.render(React.createElement(FieldCalcScreen));
  expect(view.getByText('87 m off the line')).toBeTruthy();
  rtl.fireEvent.changeText(view.getByTestId('drift-deg'), '200');
  expect(view.getByText('Enter a distance and an error from -180 to 180')).toBeTruthy();
});

it('shows a panel size once both solar inputs are positive, and the hint when one is blank', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { FieldCalcScreen } = require('../../../src/screens/FieldCalcScreen');

  const view = rtl.render(React.createElement(FieldCalcScreen));
  rtl.fireEvent.changeText(view.getByTestId('solar-wh'), '1000');
  rtl.fireEvent.changeText(view.getByTestId('solar-sun'), '5');
  expect(view.getByTestId('solar-result').props.children).toMatch(/^\d+ W panel$/);
  rtl.fireEvent.changeText(view.getByTestId('solar-sun'), '');
  expect(view.getByTestId('solar-result').props.children).toBe('Enter a positive number for each field');
});

it('reports a clearance for the default radio path', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { FieldCalcScreen } = require('../../../src/screens/FieldCalcScreen');

  const view = rtl.render(React.createElement(FieldCalcScreen));
  expect(view.getByTestId('radio-result').props.children).toMatch(/^Clear \d+\.\d m at the midpoint$/);
});
