/** The Windows app does not offer home-screen widgets in the Widgets shelf (device feedback row 20). The phone keeps them. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; });

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), push: jest.fn(), goBack: jest.fn() }) }));

it('shows the widget buttons on the phone and no widgets at all in the Windows app', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { WidgetsShelf } = require('../../src/toolsLibrary/WidgetsShelf');

  const phone = rtl.render(React.createElement(WidgetsShelf));
  expect(phone.getByTestId('widgets-create')).toBeTruthy();
  phone.unmount();

  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  const windows = rtl.render(React.createElement(WidgetsShelf));
  expect(windows.queryByTestId('tools-widgets')).toBeNull();
  expect(windows.queryByTestId('widgets-create')).toBeNull();
});
