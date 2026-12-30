/** Results from the tools can be copied in one tap, and the button says it worked. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

installNativeBoundary({ fs: true });
const React = require('react');
const { Clipboard } = require('react-native');
const { NavigationContainer } = require('@react-navigation/native');
const { render, fireEvent, cleanup } = requireRTL();

afterEach(cleanup);

const mount = (Screen: any) => render(React.createElement(NavigationContainer, null, React.createElement(Screen)));

it('copies a field calculator result and says so', () => {
  const copied = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const { FieldCalcScreen } = require('../../src/screens/FieldCalcScreen');
  const ui = mount(FieldCalcScreen);
  fireEvent.press(ui.getByTestId('solar-copy'));
  expect(copied).toHaveBeenLastCalledWith('334 W panel');
  expect(ui.getByTestId('solar-copy')).toHaveTextContent('Copied');
  copied.mockRestore();
});

it('copies a converted amount', () => {
  const copied = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const { useCurrency } = require('../../src/currency/store');
  useCurrency.getState().set({ from: 'USD', to: 'EUR', amount: '10' });
  useCurrency.getState().setOwn('USD>EUR', 0.5);
  const { CurrencyScreen } = require('../../src/currency/CurrencyScreen');
  const ui = mount(CurrencyScreen);
  fireEvent.press(ui.getByTestId('currency-copy'));
  expect(copied.mock.calls[0][0]).toContain('5');
  expect(copied.mock.calls[0][0]).toContain('EUR');
  copied.mockRestore();
});
