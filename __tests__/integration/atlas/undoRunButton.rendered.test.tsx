/**
 * Agent activity: a coding run's changes can be taken back in one press. Fakes only the file system (device boundary).
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('takes back every file a coding run changed, and leaves other changes', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const RNFS = require('react-native-fs');
  const { useUndoLog, rememberBeforeChange, inUndoRun } = require('../../../src/services/undo/undoLog');
  const { AgentActivityScreen } = require('../../../src/screens/AgentActivityScreen');
  RNFS.exists.mockResolvedValue(false);
  await inUndoRun('coding-7', () => rememberBeforeChange('/w/a.ts', 'Created'));
  await inUndoRun('coding-7', () => rememberBeforeChange('/w/b.ts', 'Created'));
  await rememberBeforeChange('/w/other.md', 'Created');

  // The created files exist on disk now, so undo removes them.
  RNFS.exists.mockResolvedValue(true);
  const screen = rtl.render(React.createElement(AgentActivityScreen, {}));
  rtl.fireEvent.press(await screen.findByTestId('undo-run-coding-7'));
  await rtl.waitFor(() => expect(useUndoLog.getState().entries.map((e: { path: string }) => e.path)).toEqual(['/w/other.md']));
  expect(RNFS.unlink).toHaveBeenCalledWith('/w/a.ts');
  expect(RNFS.unlink).toHaveBeenCalledWith('/w/b.ts');
});
