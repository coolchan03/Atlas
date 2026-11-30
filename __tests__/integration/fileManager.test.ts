/** The file manager tools in the workspace folder: plan without touching anything, apply after a yes, never overwrite, undo. Fake: the phone's file system only. */
import { installNativeBoundary } from '../harness/nativeBoundary';

async function setup() {
  jest.resetModules();
  const boundary: any = installNativeBoundary({ fs: true });
  const RNFS = require('react-native-fs');
  RNFS.ExternalDirectoryPath = '/ext';
  const ws = '/ext/Workspace';
  const put = async (name: string, text = 'x') => { await RNFS.mkdir(ws); await RNFS.writeFile(`${ws}/${name}`, text); };
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  return { RNFS, ws, put, boundary, call: (name: string, args: object, ctx: object = { confirm: async () => true }): Promise<any> => tools.callTool(name, args, ctx) };
}

it('plans by type without moving anything, and spots likely copies', async () => {
  const { RNFS, ws, put, call } = await setup();
  await put('report.pdf', 'aaaa'); await put('report (2).pdf', 'aaaa'); await put('photo.jpg', 'bb'); await put('notes.txt', 'c'); await put('.hidden', 'z');
  const plan = await call('files_plan', {});
  expect(plan.result.moves.sort()).toEqual(['notes.txt -> Documents/notes.txt', 'photo.jpg -> Images/photo.jpg', 'report (2).pdf -> Documents/report (2).pdf', 'report.pdf -> Documents/report.pdf']);
  expect(plan.result.likelyCopies).toEqual([['report (2).pdf', 'report.pdf']]);
  expect(plan.result.leftAlone).toBe(1);
  expect(await RNFS.exists(`${ws}/report.pdf`)).toBe(true); // nothing moved yet
});

it('asks before moving, moves, never overwrites, and undoes', async () => {
  const { RNFS, ws, put, call } = await setup();
  await put('a.pdf', '1'); await put('b.png', '2');
  const id = (await call('files_plan', {})).result.id;
  expect((await call('files_apply', { id }, {})).error).toMatch(/needs the person's permission/);
  expect((await call('files_apply', { id }, { confirm: async () => false })).error).toMatch(/said no/);
  expect(await RNFS.exists(`${ws}/a.pdf`)).toBe(true);
  await RNFS.mkdir(`${ws}/Images`); // a file already in the way must survive
  await RNFS.writeFile(`${ws}/Images/b.png`, 'keep me');
  const applied = await call('files_apply', { id });
  expect(applied.result.moved).toBe(1);
  expect(applied.result.leftAlone[0]).toMatch(/already exists/);
  expect(await RNFS.exists(`${ws}/Documents/a.pdf`)).toBe(true);
  expect(await RNFS.readFile(`${ws}/Images/b.png`, 'utf8')).toBe('keep me');
  expect((await call('files_apply', { id })).error).toMatch(/already applied/);
  const undone = await call('files_undo', { id });
  expect(undone.result.restored).toBe(1);
  expect(await RNFS.exists(`${ws}/a.pdf`)).toBe(true);
  expect((await call('files_undo', { id })).error).toMatch(/not been applied/);
});

it('stays inside the workspace and plans by month', async () => {
  const { put, call } = await setup();
  await put('x.txt');
  expect((await call('files_plan', { folder: '../secrets' })).error).toMatch(/inside the Atlas workspace/);
  expect((await call('files_plan', { folder: 'nowhere' })).error).toMatch(/does not exist/);
  const m = await call('files_plan', { mode: 'month' });
  expect(m.result.moves[0]).toMatch(/^x\.txt -> \d{4}-\d{2}\/x\.txt$/);
});
