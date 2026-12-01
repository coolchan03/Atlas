import { requireRTL } from '../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }) }));
// The Knowledge base is a SQLite file on the phone: a stand-in with two stored documents.
jest.mock('../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: async () => [{ id: 1, name: 'Lease Act.txt', enabled: 1 }, { id: 2, name: 'Switched off.txt', enabled: 0 }, { id: 3, name: 'Tribunal ruling.txt', enabled: 1 }],
    readDocumentText: async (_p: string, id: number) => (id === 1
      ? 'The Lease Act says a landlord must give 60 days written notice before raising the rent, and the notice must name the new rent.'
      : 'In the Tribunal ruling the tenant won because the landlord gave only 30 days notice. The Lease Act was applied.'),
  },
}));
const mockFiles = new Map<string, string>();
jest.mock('../../src/atlasTools/deviceTools', () => ({ workspaceDir: async () => '/atlas' }));
jest.mock('react-native-fs', () => ({ DocumentDirectoryPath: '/docs', exists: async (p: string) => mockFiles.has(p), copyFile: async (_f: string, to: string) => { mockFiles.set(to, 'docx'); }, mkdir: async () => undefined, unlink: async () => undefined, writeFile: async (p: string, t: string) => { mockFiles.set(p, t); }, readFile: async (p: string) => mockFiles.get(p) ?? '' }));
const mockWriteDocx = jest.fn(async () => '/cache/report.docx');
jest.mock('../../src/services/docxExport', () => ({ writeDocx: (...a: unknown[]) => (mockWriteDocx as any)(...a) }));
const mockShare = jest.fn(async () => true);
jest.mock('../../src/utils/shareItem', () => ({ shareItem: (...a: unknown[]) => (mockShare as any)(...a) }));
const mockModel = jest.fn(async (system: string, user: string) => {
  if (/Answer using ONLY/.test(system)) return 'The landlord must give 60 days notice (Lease Act.txt).';
  if (/brief overview/.test(user)) return 'Both documents are about notice before a rent rise in a lease.';
  if (/disagree, repeat/.test(user)) return 'The ruling applies the Lease Act and found the landlord gave too little notice.';
  if (/hard terms/.test(user)) return 'notice: written warning before a change takes effect.';
  return /Tribunal/.test(user) ? 'The tenant won because only 30 days notice was given instead of 60.' : 'A landlord must give 60 days written notice before a rent rise.';
});
jest.mock('../../src/study/engine', () => ({ askShaped: (...a: [string, string]) => mockModel(...a), askModel: (...a: [string, string]) => mockModel(...a) }));


/** The watch screen for the run that was just started (the setup screen opens it with the run's id). */
const watch = (rtl: ReturnType<typeof requireRTL>, React: any, jobId: string) => {
  const { LongRunRunScreen } = require('../../src/longrun/LongRunRunScreen');
  const { NavigationRouteContext } = require('@react-navigation/native');
  return rtl.render(React.createElement(NavigationRouteContext.Provider, { value: { key: 'r', name: 'LongRunRun', params: { jobId } } }, React.createElement(LongRunRunScreen)));
};

const flush = async (rtl: ReturnType<typeof requireRTL>) => { await rtl.act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };

it('starts from a project, skipping documents that are switched off, then answers a question from the results, and saves the run as one Word document', async () => {
  const rtl = requireRTL();
  const React = require('react');
  const { useAppStore, useChatStore } = require('../../src/stores');
  const { useProjectStore } = require('../../src/stores/projectStore');
  const { LongRunScreen } = require('../../src/longrun/LongRunScreen');
  useAppStore.setState({ activeModelId: 'm1', downloadedModels: [{ id: 'm1' }] });
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Tenancy law' }] });

  const view = rtl.render(React.createElement(LongRunScreen));
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('longrun-project-p1')); });
  await flush(rtl);
  expect(view.getByTestId('longrun-doc-1')).toBeTruthy();
  expect(view.queryByTestId('longrun-doc-2')).toBeNull(); // the switched-off document is left out
  rtl.fireEvent.changeText(view.getByTestId('longrun-instruction'), 'Summarize in plain English');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('longrun-start')); });
  await flush(rtl);
  expect(view.getByTestId('longrun-status').props.children).toBe('Finished: 2 of 2 documents');
  const { useLongRuns } = require('../../src/longrun/store');
  view.unmount();
  const run = watch(rtl, React, useLongRuns.getState().jobs[0].id);

  // Ask afterwards: answered from the closest summary, in the run's chat.
  rtl.fireEvent.changeText(run.getByTestId('longrun-ask-input'), 'How many days notice must a landlord give?');
  await rtl.act(async () => { rtl.fireEvent.press(run.getByTestId('longrun-ask')); });
  await flush(rtl);
  expect(run.getByTestId('longrun-answer').props.children).toMatch(/60 days notice/);
  const conversationId = useLongRuns.getState().jobs[0].conversationId;
  const chat = useChatStore.getState().conversations.find((c: any) => c.id === conversationId).messages.map((m: any) => m.content as string);
  expect(chat).toContain('How many days notice must a landlord give?');
  expect(chat.some((m: string) => /^The landlord must give 60 days notice/.test(m))).toBe(true);
  // Nothing in the summaries is close: it says so without asking the AI.
  const before = mockModel.mock.calls.length;
  rtl.fireEvent.changeText(run.getByTestId('longrun-ask-input'), 'zzzz qqqq xxxx');
  await rtl.act(async () => { rtl.fireEvent.press(run.getByTestId('longrun-ask')); });
  await flush(rtl);
  expect(run.getByTestId('longrun-answer').props.children).toMatch(/could not find anything/);
  expect(mockModel.mock.calls.length).toBe(before);

  // One Word document: the task, overview, conflicts, contents (with what each names), every summary, the glossary.
  await rtl.act(async () => { rtl.fireEvent.press(run.getByTestId('longrun-export')); });
  const [title, markdown] = mockWriteDocx.mock.calls[mockWriteDocx.mock.calls.length - 1] as unknown as [string, string];
  expect(title).toBe('Long run report');
  expect(markdown).toMatch(/## Overview\nBoth documents are about notice/);
  expect(markdown).toMatch(/## Conflicts and overlaps\nThe ruling applies the Lease Act/);
  expect(markdown).toMatch(/- 2\. Tribunal ruling\.txt \(names Lease Act\.txt\)/);
  expect(markdown).toMatch(/### Lease Act\.txt\nA landlord must give 60 days written notice/);
  expect(markdown).toMatch(/## Plain-English glossary\nnotice: written warning/);
  // Not read from a folder: the report is written into the Atlas folder as soon as the run finishes, and Share sends that file.
  const day = new Date().toISOString().slice(0, 10);
  expect(mockFiles.has(`/atlas/Long run report ${day}.docx`)).toBe(true);
  expect(mockShare).toHaveBeenCalledWith({ title: 'Long run report', file: `/atlas/Long run report ${day}.docx` });
});
