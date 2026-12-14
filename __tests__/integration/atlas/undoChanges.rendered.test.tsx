/**
 * Atlas's file changes can be taken back from Agent activity: undoing a replace puts the old text back, and undoing a create
 * removes the file. Fakes only the file system and the confirm dialog (the device boundary).
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

type AlertButton = { text: string; style?: string; onPress?: () => void };

it('undoes a replaced file back to its old text, then undoes the creation', async () => {
  const boundary = installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { writeFile, workspaceDir } = require('../../../src/atlasTools/deviceTools');
  const { useUndoLog } = require('../../../src/services/undo/undoLog');
  const { AgentActivityScreen } = require('../../../src/screens/AgentActivityScreen');
  const RNFS = require('react-native-fs');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => {
    (args[2] as AlertButton[]).find((b) => b.style !== 'cancel')?.onPress?.();
  });

  const path = `${await workspaceDir()}/chapter.txt`;
  expect(await writeFile('chapter.txt', 'First draft.')).toContain('can undo this');
  expect(await writeFile('chapter.txt', 'Second draft.')).toContain('can undo this');
  expect(await RNFS.readFile(path, 'utf8')).toBe('Second draft.');

  const view = rtl.render(React.createElement(AgentActivityScreen));
  const [replaced, created] = useUndoLog.getState().entries;
  expect(replaced.note).toBe('Replaced');
  expect(created.note).toBe('Created');

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`undo-${replaced.id}`)); });
  expect(await RNFS.readFile(path, 'utf8')).toBe('First draft.');

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`undo-${created.id}`)); });
  expect(await RNFS.exists(path)).toBe(false);
  expect(view.queryByTestId(`change-${created.id}`)).toBeNull();
  expect(boundary).toBeTruthy();
  alert.mockRestore();
});

it('shows the lines a change added and removed, and hides them again', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { writeFile } = require('../../../src/atlasTools/deviceTools');
  const { useUndoLog } = require('../../../src/services/undo/undoLog');
  const { AgentActivityScreen } = require('../../../src/screens/AgentActivityScreen');
  const { Alert } = require('react-native');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => {
    (args[2] as AlertButton[]).find((b) => b.style !== 'cancel')?.onPress?.();
  });
  await writeFile('notes.txt', 'one\ntwo\nthree');
  await writeFile('notes.txt', 'one\n2\nthree\nfour');
  const [replaced] = useUndoLog.getState().entries;
  const view = rtl.render(React.createElement(AgentActivityScreen));
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`changes-${replaced.id}`)); });
  const diff = view.getByTestId(`diff-${replaced.id}`);
  expect(diff.props.children).toContain('- two');
  expect(diff.props.children).toContain('+ 2');
  expect(diff.props.children).toContain('+ four');
  expect(view.getByText('Hide changes')).toBeTruthy();
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`changes-${replaced.id}`)); });
  expect(view.queryByTestId(`diff-${replaced.id}`)).toBeNull();
  alert.mockRestore();
});
