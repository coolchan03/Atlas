export {}; // a module, so its names do not clash with other test files
/** After a crash the journal is still there when the app is opened again, and again: the last launches are kept, each saying how the one before it ended. */
const mockJournalFiles = new Map<string, string>();
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/docs',
  exists: async (p: string) => mockJournalFiles.has(p),
  readFile: async (p: string) => mockJournalFiles.get(p) ?? '',
  appendFile: async (p: string, t: string) => { mockJournalFiles.set(p, (mockJournalFiles.get(p) ?? '') + t); },
  writeFile: async (p: string, t: string) => { mockJournalFiles.set(p, t); },
  unlink: async (p: string) => { mockJournalFiles.delete(p); },
  moveFile: async (a: string, b: string) => { mockJournalFiles.set(b, mockJournalFiles.get(a) ?? ''); mockJournalFiles.delete(a); },
  stat: async (p: string) => ({ size: (mockJournalFiles.get(p) ?? '').length }),
}));

type Journal = typeof import('../../../src/utils/crashJournal');

/** One app launch: a fresh copy of the module, as after the process was killed and started again. */
async function launch(act: (j: Journal) => void): Promise<Journal> {
  let j!: Journal;
  jest.isolateModules(() => { j = require('../../../src/utils/crashJournal'); });
  await j.startCrashJournal('test');
  act(j);
  jest.advanceTimersByTime(1500);
  await Promise.resolve(); await Promise.resolve();
  for (let i = 0; i < 10; i++) await Promise.resolve();
  return j;
}

describe('crash journal across launches', () => {
  beforeEach(() => { mockJournalFiles.clear(); jest.useFakeTimers(); });
  afterEach(() => jest.useRealTimers());

  it('describes how a launch ended in plain words', async () => {
    const { describeEnd } = require('../../../src/utils/crashJournal') as Journal;
    expect(describeEnd('a\nERROR FATAL TypeError: x is undefined\n')).toMatch(/JavaScript error/);
    expect(describeEnd('a\nEVENT app moved to the background (background)\nEVENT heartbeat: app running\n')).toMatch(/background/);
    expect(describeEnd('a\nEVENT heartbeat: app running\nEVENT reading 90000 characters in parts\n')).toMatch(/no error recorded/);
  });

  it('keeps a crashed launch through two more launches and says how it ended', async () => {
    await launch((j) => j.journalEvent('[ChatGen] a long message was sent: 90000 characters')); // this one dies without a trace
    await launch((j) => j.journalEvent('second launch'));
    const third = await launch((j) => j.journalEvent('third launch'));
    const all = (await third.readPreviousJournal()) ?? '';
    expect(all).toContain('a long message was sent: 90000 characters');
    expect(all).toContain('second launch');
    expect(all).toMatch(/the launch before this one ended: stopped while running/);
  });

  it('keeps no more than five earlier launches', async () => {
    for (let n = 1; n <= 8; n++) await launch((j) => j.journalEvent(`launch number ${n}`));
    const last = await launch(() => undefined);
    const all = (await last.readPreviousJournal(1_000_000)) ?? '';
    expect(all).toContain('launch number 8');
    expect(all).toContain('launch number 4');
    expect(all).not.toContain('launch number 3');
  });

  it('redacts sensitive details from new and previously retained crash journal lines', async () => {
    await launch((j) => j.journalEvent('failed C:\\Users\\Jordan Smith\\Taxes\\return.pdf token=sk-abcdef123456789 for jordan@example.com'));
    const next = await launch(() => undefined);
    const report = (await next.readPreviousJournal()) ?? '';
    for (const value of ['C:\\Users', 'return.pdf', 'sk-abcdef123456789', 'jordan@example.com']) expect(report).not.toContain(value);
    expect(report).toContain('[path]');
    expect(report).toContain('[email]');
  });
});
