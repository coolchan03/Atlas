import { requireRTL } from '../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }) }));
jest.mock('@react-native-documents/picker', () => ({ pickDirectory: jest.fn(async () => ({ uri: 'file:///phone/Cases' })), isErrorWithCode: () => false, errorCodes: {} }));
// The phone's files: a folder with a sub-folder, one file Atlas cannot read, and one that cannot be opened the first time.
const mockTree: Record<string, Array<{ name: string; dir?: boolean; size?: number }>> = {
  '/phone/Cases': [{ name: 'Brown v Board.pdf', size: 2_000_000 }, { name: 'photo.jpg', size: 900_000 }, { name: 'Older', dir: true }],
  '/phone/Cases/Older': [{ name: 'Smith v Jones.txt', size: 40_000 }],
};
const mockSaved = new Map<string, string>();
jest.mock('../../src/services/docxExport', () => ({ writeDocx: async () => '/cache/report.docx' }));
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/docs', exists: async (p: string) => p in mockTree || mockSaved.has(p), mkdir: async () => undefined, unlink: async () => undefined, readFile: async () => '',
  writeFile: async (p: string, t: string) => { mockSaved.set(p, t); }, copyFile: async (_from: string, to: string) => { mockSaved.set(to, 'docx'); },
  readDir: async (dir: string) => (mockTree[dir] ?? []).map((e) => ({ name: e.name, path: `${dir}/${e.name}`, size: e.size ?? 0, isDirectory: () => !!e.dir })),
}));
let mockSmithBroken = true;
const mockOpened: string[] = [];
jest.mock('../../src/services/documentService', () => ({
  documentService: {
    isSupported: (name: string) => /\.(pdf|txt)$/i.test(name),
    textFromPicked: async (path: string) => {
      mockOpened.push(path);
      if (/Smith/.test(path) && mockSmithBroken) throw new Error('Permission denied');
      return /Brown/.test(path) ? 'In Brown the court held that separate schools for children of different races are unequal and unlawful.' : 'In Smith the court applied the rule in Brown v Board and ordered the school to admit the pupil.';
    },
  },
}));
const mockModel = jest.fn(async (_s: string, user: string) => {
  if (/hard terms|disagree, repeat|brief overview/.test(user)) return 'Both cases are about equal schooling for children.';
  return /Smith/.test(user) ? 'The court ordered the school to admit the pupil, following Brown.' : 'The court held that separate schools are unequal and unlawful.';
});
jest.mock('../../src/study/engine', () => ({ askShaped: (...a: [string, string]) => mockModel(...a), askModel: (...a: [string, string]) => mockModel(...a) }));


/** The watch screen for the run that was just started (the setup screen opens it with the run's id). */
const watch = (rtl: ReturnType<typeof requireRTL>, React: any, jobId: string) => {
  const { LongRunRunScreen } = require('../../src/longrun/LongRunRunScreen');
  const { NavigationRouteContext } = require('@react-navigation/native');
  return rtl.render(React.createElement(NavigationRouteContext.Provider, { value: { key: 'r', name: 'LongRunRun', params: { jobId } } }, React.createElement(LongRunRunScreen)));
};

const flush = async (rtl: ReturnType<typeof requireRTL>) => { await rtl.act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };

it('runs over a whole folder: lists what it can read (sub-folders too), opens each file only when its turn comes, and retries a file that could not be opened', async () => {
  const rtl = requireRTL();
  const React = require('react');
  const { useAppStore } = require('../../src/stores');
  const { LongRunScreen } = require('../../src/longrun/LongRunScreen');
  useAppStore.setState({ activeModelId: 'm1', downloadedModels: [{ id: 'm1' }] });

  const view = rtl.render(React.createElement(LongRunScreen));
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('longrun-folder')); });
  await flush(rtl);
  expect(view.getByText('/phone/Cases')).toBeTruthy();
  expect(view.getByTestId('longrun-folder-count').props.children).toMatch(/^2 documents, 2\.0 MB\./); // the photo is not a document
  expect(view.getByText('Older/Smith v Jones.txt')).toBeTruthy();
  expect(mockOpened).toEqual([]); // nothing is opened just to list the folder

  rtl.fireEvent.changeText(view.getByTestId('longrun-instruction'), 'Summarize in plain English');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('longrun-start')); });
  await flush(rtl);
  expect(mockOpened).toEqual(['/phone/Cases/Brown v Board.pdf', '/phone/Cases/Older/Smith v Jones.txt']);
  // The file that could not be opened is a failed document, the run still finishes.
  expect(view.getByTestId('longrun-status').props.children).toBe('Finished: 2 of 2 documents');
  const { useLongRuns } = require('../../src/longrun/store');
  const run = watch(rtl, React, useLongRuns.getState().jobs[0].id);
  expect(run.getByTestId('longrun-retry')).toBeTruthy();
  // The report is a new file beside the documents, in Word and Markdown, and the run says where.
  const day = new Date().toISOString().slice(0, 10);
  expect(mockSaved.has(`/phone/Cases/Long run report ${day}.docx`)).toBe(true);
  expect(mockSaved.get(`/phone/Cases/Long run report ${day}.md`)).toMatch(/^# Long run report\nTask: Summarize in plain English/);
  expect(run.getByTestId('longrun-report-path').props.children).toBe(`Report saved: /phone/Cases/Long run report ${day}.docx`);
  expect(view.getByText('How it works')).toBeTruthy();
  expect(run.getByTestId('longrun-chip-u1').props.children).toBe('Failed'); // the file that could not be opened is shown as failed

  // Access comes back: retry does only the failed one and rewrites the closing sections.
  mockSmithBroken = false;
  mockOpened.length = 0;
  await rtl.act(async () => { rtl.fireEvent.press(run.getByTestId('longrun-retry')); });
  await flush(rtl);
  expect(mockOpened).toEqual(['/phone/Cases/Older/Smith v Jones.txt']);
  expect(run.queryByTestId('longrun-retry')).toBeNull();
  expect(run.getByTestId('longrun-chip-u1').props.children).toBe('Done');
  expect(view.getByTestId('longrun-status').props.children).toBe('Finished: 2 of 2 documents');

  // The retried run writes its report under a free name, and the old report is not read as a document next time.
  expect(mockSaved.has(`/phone/Cases/Long run report ${day} (2).docx`)).toBe(true);
  mockTree['/phone/Cases'].push({ name: `Long run report ${day}.docx`, size: 9000 });
  // (a second screen in one test detaches the first, so the setup screen is opened again)
  run.unmount();
  const again = rtl.render(React.createElement(LongRunScreen));
  await rtl.act(async () => { rtl.fireEvent.press(again.getByTestId('longrun-folder')); });
  await flush(rtl);
  expect(again.getByTestId('longrun-folder-count').props.children).toMatch(/^2 documents/);

  // A path that is not there says so in plain words.
  rtl.fireEvent.changeText(again.getByTestId('longrun-path'), '/nowhere');
  await rtl.act(async () => { rtl.fireEvent.press(again.getByTestId('longrun-use-path')); });
  await flush(rtl);
  expect(again.getByTestId('longrun-error').props.children).toBe('That folder was not found on this phone.');
});
