/** A coding run's file changes are filed under the run, so the run can be taken back in one step. */
import RNFS from 'react-native-fs';
import { inUndoRun, rememberBeforeChange, undoRun, useUndoLog } from '../../../src/services/undo/undoLog';

beforeEach(() => { useUndoLog.setState({ entries: [] }); });

it('takes back only the changes made under the run, and leaves the others', async () => {
  (RNFS.exists as jest.Mock).mockResolvedValue(false);
  await inUndoRun('coding-1', () => rememberBeforeChange('/x/a.ts', 'Created'));
  await rememberBeforeChange('/x/other.ts', 'Created');
  const entries = useUndoLog.getState().entries;
  expect(entries.find((e) => e.path === '/x/a.ts')?.run).toBe('coding-1');
  expect(entries.find((e) => e.path === '/x/other.ts')?.run).toBeUndefined();
  const lines = await undoRun('coding-1');
  expect(lines).toEqual(['Undone: /x/a.ts']);
  expect(useUndoLog.getState().entries.map((e) => e.path)).toEqual(['/x/other.ts']);
});
