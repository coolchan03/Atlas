/** S2-05: Game sheets and dice stay out of the primary tool list until the person shows them under Hidden tools. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => false, getParent: () => ({ navigate: jest.fn() }) }),
  useRoute: () => ({ params: {} }),
}));
jest.mock('../../../src/shell/destinations', () => ({
  ...jest.requireActual('../../../src/shell/destinations'), go: jest.fn(), goTab: jest.fn(),
}));

beforeEach(() => { installNativeBoundary({ fs: true }); });

it('keeps Game sheets and dice hidden from the main Tools list, then lets the person show it from Hidden tools', () => {
  const rtl = requireRTL();
  const React = require('react');
  require('../../../src/widgets/host/builtin');
  const { ToolsLibraryScreen } = require('../../../src/toolsLibrary/ToolsLibraryScreen');
  const { useHiddenTools } = require('../../../src/toolsLibrary/hiddenTools');
  useHiddenTools.setState({ hidden: ['calculator', 'app:GameSheets'] });
  const view = rtl.render(React.createElement(ToolsLibraryScreen));
  expect(view.queryByTestId('tools-item-app:GameSheets')).toBeNull();
  rtl.fireEvent.changeText(view.getByTestId('tools-search'), 'game sheets');
  expect(view.queryByTestId('tools-item-app:GameSheets')).toBeNull();
  rtl.fireEvent.changeText(view.getByTestId('tools-search'), '');
  rtl.fireEvent.press(view.getByTestId('tools-hidden-toggle'));
  expect(view.getByTestId('tools-item-app:GameSheets')).toBeTruthy();
  expect(useHiddenTools.getState().hidden).toContain('app:GameSheets');

  rtl.fireEvent.press(view.getByTestId('tools-hide-app:GameSheets'));
  expect(useHiddenTools.getState().hidden).not.toContain('app:GameSheets');
  rtl.fireEvent.changeText(view.getByTestId('tools-search'), 'game sheets');
  expect(view.getByTestId('tools-item-app:GameSheets')).toBeTruthy();
  // The Game sheets screen and the Game Master tool still exist for contextual use.
  expect(require('../../../src/platform/screenManifest').declaredScreenNames()).toContain('GameSheets');
  expect(require('../../../src/game/gameSheetTool')).toBeTruthy();
});
