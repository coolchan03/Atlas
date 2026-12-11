/** Rewind to a message takes back the file changes made at or after it, newest first, and leaves older ones. */
import RNFS from 'react-native-fs';
import { changesSince, undoSince, useUndoLog } from '../../../src/services/undo/undoLog';

const entry = (id: string, at: number, path: string) => ({ id, at, path, note: 'Created', existed: false });

beforeEach(() => {
  useUndoLog.setState({ entries: [entry('new', 300, '/x/new.ts'), entry('mid', 200, '/x/mid.ts'), entry('old', 50, '/x/old.ts')] });
  (RNFS.exists as jest.Mock).mockResolvedValue(true);
});

it('lists only the changes at or after the time, newest first', () => {
  expect(changesSince(200).map(e => e.id)).toEqual(['new', 'mid']);
  expect(changesSince(1000)).toEqual([]);
});

it('takes back those changes and keeps the older ones in the list', async () => {
  const lines = await undoSince(200);
  expect(lines).toEqual(['Undone: /x/new.ts', 'Undone: /x/mid.ts']);
  expect(useUndoLog.getState().entries.map(e => e.id)).toEqual(['old']);
});
