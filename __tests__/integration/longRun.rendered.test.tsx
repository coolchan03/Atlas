import { requireRTL } from '../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }) }));
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => [{ uri: 'file:///a', name: 'Statute A.pdf' }, { uri: 'file:///b', name: 'Case B.pdf' }, { uri: 'file:///c', name: 'Empty C.pdf' }]),
  types: { allFiles: '*/*' }, isErrorWithCode: () => false, errorCodes: {},
}));
const TEXT: Record<string, string> = {
  'Statute A.pdf': 'Section 4. A landlord must return the deposit within 21 days after the tenant leaves. A late return costs the landlord a penalty of 250 dollars.',
  'Case B.pdf': 'Applying Statute A, the court held that the landlord had kept the deposit for 40 days and ordered the landlord to pay the deposit back with interest.',
  'Empty C.pdf': 'n/a',
};
jest.mock('../../src/services/documentService', () => ({ documentService: { textFromPicked: async (_u: string, name: string) => TEXT[name] } }));
// The phone's files: a map in memory.
const mockFiles = new Map<string, string>();
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/docs', mkdir: async () => undefined, unlink: async () => undefined,
  writeFile: async (p: string, t: string) => { mockFiles.set(p, t); }, readFile: async (p: string) => mockFiles.get(p) ?? '',
}));
// The AI: a scripted model. The case's summary invents a figure, and a gate holds it so the run can be paused while it is being read.
const mockGate = { release: () => undefined as void, wait: null as Promise<void> | null };
const mockModel = jest.fn(async (system: string, user: string) => {
  if (/brief overview/.test(user)) return 'Both documents are about deposits: the statute sets the 21 day limit and the case applies it.';
  if (/disagree, repeat/.test(user)) return 'The case applies the statute; nothing conflicts between Statute A.pdf and Case B.pdf.';
  if (/hard terms/.test(user)) return 'deposit: money a tenant pays up front and gets back at the end.';
  if (/Case B/.test(user)) { await mockGate.wait; return 'The court said the landlord "kept the deposit for 40 days" and "acted in bad faith toward the tenant", with 1,200 dollars of interest.'; }
  return 'The landlord must give the deposit back within 21 days, or pay a 250 dollar penalty.';
});
jest.mock('../../src/study/engine', () => ({ askShaped: (...a: [string, string]) => mockModel(...a), askModel: jest.fn() }));


/** The watch screen for the run that was just started (the setup screen opens it with the run's id). */
const watch = (rtl: ReturnType<typeof requireRTL>, React: any, jobId: string) => {
  const { LongRunRunScreen } = require('../../src/longrun/LongRunRunScreen');
  const { NavigationRouteContext } = require('@react-navigation/native');
  return rtl.render(React.createElement(NavigationRouteContext.Provider, { value: { key: 'r', name: 'LongRunRun', params: { jobId } } }, React.createElement(LongRunRunScreen)));
};

const flush = async (rtl: ReturnType<typeof requireRTL>) => { await rtl.act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };

it('works through many documents unattended: results land in the chat as they finish, it pauses and resumes, flags a figure the document lacks, survives a bad file, and a closed app comes back paused', async () => {
  const rtl = requireRTL();
  const React = require('react');
  const { useAppStore, useChatStore } = require('../../src/stores');
  const { useLongRuns } = require('../../src/longrun/store');
  const { LongRunScreen } = require('../../src/longrun/LongRunScreen');
  useAppStore.setState({ activeModelId: 'm1', downloadedModels: [{ id: 'm1' }] });
  mockGate.wait = new Promise<void>((r) => { mockGate.release = r as () => void; });

  const view = rtl.render(React.createElement(LongRunScreen));
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('longrun-choose')); });
  expect(view.getByTestId('longrun-doc-2')).toBeTruthy();
  rtl.fireEvent.changeText(view.getByTestId('longrun-instruction'), 'Summarize in plain English');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('longrun-start')); });
  await flush(rtl);

  // The first document is done and already in the chat; the second is being read (held by the gate), and the person opens the chat.
  expect(mockNavigate.mock.calls[0][0]).toBe('LongRunRun'); // the start opens the watch screen
  const conversationId = useLongRuns.getState().jobs[0].conversationId;
  const chat = () => useChatStore.getState().conversations.find((c: any) => c.id === conversationId).messages.map((m: any) => m.content as string);
  expect(chat().some((m: string) => /^Statute A\.pdf\nThe landlord must give the deposit back within 21 days/.test(m))).toBe(true);
  expect(chat().some((m: string) => /Long run: 1 of 3 documents done\. Now reading: Case B\.pdf/.test(m))).toBe(true);
  expect(view.getByTestId('longrun-status').props.children).toBe('Running: 1 of 3 documents');

  // Pause while the second document is being read: that one is finished, then it stops before the third.
  rtl.fireEvent.press(view.getByTestId('longrun-pause'));
  mockGate.release();
  await flush(rtl);
  expect(view.getByTestId('longrun-status').props.children).toBe('Paused: 2 of 3 documents');
  const callsWhenPaused = mockModel.mock.calls.length;

  // Resume: the finished documents are not read again; the empty file fails with a plain reason and the run still finishes with an overview.
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('longrun-resume')); });
  await flush(rtl);
  expect(view.getByTestId('longrun-status').props.children).toBe('Finished: 3 of 3 documents');
  expect(mockModel.mock.calls.slice(callsWhenPaused).some(([, u]) => /Statute A|Case B/.test(u as string) && !/Summaries:/.test(u as string))).toBe(false);
  const messages = chat();
  expect(messages.filter((m: string) => m.startsWith('Statute A.pdf')).length).toBe(1); // never posted twice
  const caseMessage = messages.find((m: string) => m.startsWith('Case B.pdf')) as string;
  expect(caseMessage).toMatch(/Check against the document: these figures are not in it: 1,200\./);
  expect(caseMessage).toMatch(/"kept the deposit for 40 days"/); // a real quote stays
  expect(caseMessage).toMatch(/\[quote removed: not found in the document\]/); // an invented one is taken out
  expect(caseMessage).not.toMatch(/bad faith/);
  expect(caseMessage).toMatch(/Names: Statute A\.pdf\./); // found by code, not by the AI
  expect(messages.some((m: string) => /^Conflicts and overlaps\nThe case applies the statute/.test(m))).toBe(true);
  expect(messages.some((m: string) => /^Plain-English glossary\ndeposit: money a tenant/.test(m))).toBe(true);
  expect(messages.some((m: string) => /^Empty C\.pdf\nCould not be done: There is hardly any text/.test(m))).toBe(true);
  expect(messages.some((m: string) => /^Overview\nBoth documents are about deposits/.test(m))).toBe(true);
  expect(messages.some((m: string) => /Long run finished: 3 of 3 documents\.\n1 could not be done/.test(m))).toBe(true);

  // The app is closed in the middle of a run: when it is opened again that run is shown paused, with its results kept.
  const [job] = useLongRuns.getState().jobs;
  useLongRuns.setState({ jobs: [{ ...job, status: 'running', overview: undefined }] });
  await useLongRuns.persist.rehydrate();
  const back = useLongRuns.getState().jobs[0];
  expect(back.status).toBe('paused');
  expect(back.note).toMatch(/Tap Resume/);
  expect(Object.keys(back.results)).toHaveLength(3);
});
