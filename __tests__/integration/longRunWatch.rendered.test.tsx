import { requireRTL } from '../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }) }));
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => [{ uri: 'file:///a', name: 'Statute A.pdf' }, { uri: 'file:///b', name: 'Case B.pdf' }, { uri: 'file:///c', name: 'Ruling C.pdf' }]),
  types: { allFiles: '*/*' }, isErrorWithCode: () => false, errorCodes: {},
}));
const TEXT: Record<string, string> = {
  'Statute A.pdf': 'Section 4. A landlord must return the deposit within 21 days after the tenant leaves the home.',
  'Case B.pdf': 'The court held that the landlord had kept the deposit for 40 days and ordered the deposit paid back.',
  'Ruling C.pdf': 'The tribunal ruled that a tenant may deduct the cost of repairs from the rent after written notice.',
};
jest.mock('../../src/services/documentService', () => ({ documentService: { textFromPicked: async (_u: string, name: string) => TEXT[name] } }));
const mockFiles = new Map<string, string>();
jest.mock('../../src/atlasTools/deviceTools', () => ({ workspaceDir: async () => '/atlas' }));
jest.mock('../../src/services/docxExport', () => ({ writeDocx: async () => '/cache/report.docx' }));
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/docs', mkdir: async () => undefined, unlink: async () => undefined, exists: async (p: string) => mockFiles.has(p),
  writeFile: async (p: string, t: string) => { mockFiles.set(p, t); }, readFile: async (p: string) => mockFiles.get(p) ?? '', copyFile: async (_f: string, to: string) => { mockFiles.set(to, 'docx'); },
}));
// The AI is scripted. Case B is held at a gate so the run can be watched, and steered, while it is being read.
const mockGate = { release: () => undefined as void, wait: null as Promise<void> | null };
const mockCalls: Array<{ system: string; user: string }> = [];
const mockModel = jest.fn(async (system: string, user: string) => {
  mockCalls.push({ system, user });
  if (/check a summary/.test(system)) return /Case B/.test(user) ? '- The 1,200 dollars of interest is not in the document.' : 'All supported.';
  if (/brief overview|disagree, repeat|hard terms/.test(user)) return 'Three documents about tenants and landlords and what each owes the other.';
  if (/Document: Case B/.test(user)) { await mockGate.wait; return 'The court ordered the deposit back after 40 days, with 1,200 dollars of interest.'; }
  return /ten year old/.test(user) ? `Simple version of ${/Ruling C/.test(user) ? 'the ruling' : 'the statute'} for a child.` : `Plain summary of ${/Ruling C/.test(user) ? 'the ruling' : 'the statute'}.`;
});
jest.mock('../../src/study/engine', () => ({ askShaped: (...a: [string, string]) => mockModel(...a), askModel: (...a: [string, string]) => mockModel(...a) }));

const flush = async (rtl: ReturnType<typeof requireRTL>) => { await rtl.act(async () => { await new Promise((r) => setTimeout(r, 40)); }); };

it('shows what the AI is doing and what is left while it runs, changes course for the rest when told, checks its own work against the documents, and does a document again', async () => {
  const rtl = requireRTL();
  const React = require('react');
  const { useAppStore, useChatStore } = require('../../src/stores');
  const { useLongRuns } = require('../../src/longrun/store');
  const { LongRunScreen } = require('../../src/longrun/LongRunScreen');
  const { LongRunRunScreen } = require('../../src/longrun/LongRunRunScreen');
  const { NavigationRouteContext } = require('@react-navigation/native');
  useAppStore.setState({ activeModelId: 'm1', downloadedModels: [{ id: 'm1' }] });
  mockGate.wait = new Promise<void>((r) => { mockGate.release = r as () => void; });

  const setup = rtl.render(React.createElement(LongRunScreen));
  await rtl.act(async () => { rtl.fireEvent.press(setup.getByTestId('longrun-choose')); });
  rtl.fireEvent.changeText(setup.getByTestId('longrun-instruction'), 'Summarize in plain English');
  await rtl.act(async () => { rtl.fireEvent.press(setup.getByTestId('longrun-start')); });
  await flush(rtl);
  expect(mockNavigate.mock.calls[0][0]).toBe('LongRunRun');
  const jobId: string = mockNavigate.mock.calls[0][1].jobId;
  setup.unmount();

  const run = rtl.render(React.createElement(NavigationRouteContext.Provider, { value: { key: 'r', name: 'LongRunRun', params: { jobId } } }, React.createElement(LongRunRunScreen)));
  // While Case B is being read: the count, the time left, what it is doing, the latest thing the AI wrote, what is left and what is finished.
  expect(run.getByTestId('longrun-run-count').props.children).toBe('Running: 1 of 3 documents');
  expect(run.getByTestId('longrun-eta').props.children).toMatch(/left/);
  expect(run.getByTestId('longrun-now-text').props.children).toBe('Document 2 of 3: Case B.pdf');
  expect(run.getByTestId('longrun-latest').props.children).toMatch(/Plain summary of the statute/);
  expect(run.getByTestId('longrun-upnext')).toBeTruthy();
  expect(run.getByText('Ruling C.pdf')).toBeTruthy();
  expect(run.getByTestId('longrun-chip-u0').props.children).toBe('Done');

  // Change course: it finishes the step it is on (Case B, with the old instruction), then does the rest the new way.
  rtl.fireEvent.press(run.getByTestId('longrun-steer-toggle'));
  rtl.fireEvent.changeText(run.getByTestId('longrun-steer-input'), 'Explain it to a ten year old');
  rtl.fireEvent.press(run.getByTestId('longrun-steer-apply'));
  expect(run.getByTestId('longrun-stopping').props.children).toMatch(/Finishing the step it is on/);
  await rtl.act(async () => { mockGate.release(); });
  await flush(rtl);
  await flush(rtl);
  expect(run.getByTestId('longrun-run-count').props.children).toBe('Finished: 3 of 3 documents');
  const userFor = (name: string) => mockCalls.find((c) => /Instruction:/.test(c.user) && c.user.includes(`Document: ${name}`))!.user;
  expect(userFor('Case B.pdf')).toMatch(/Instruction: Summarize in plain English/);
  expect(userFor('Ruling C.pdf')).toMatch(/Instruction: Explain it to a ten year old/);
  expect(run.getByTestId('longrun-history')).toBeTruthy();
  const conversationId = useLongRuns.getState().jobs[0].conversationId;
  const chat = () => useChatStore.getState().conversations.find((c: any) => c.id === conversationId).messages.map((m: any) => m.content as string);
  expect(chat().some((m: string) => /^Changed course\. New instruction: Explain it to a ten year old/.test(m))).toBe(true);

  // Check its own work: it re-reads each document; one summary states something the document does not support.
  await rtl.act(async () => { rtl.fireEvent.press(run.getByTestId('longrun-review-all')); });
  await flush(rtl);
  await flush(rtl);
  expect(run.getByTestId('longrun-chip-u0').props.children).toBe('Checked');
  expect(run.getByTestId('longrun-chip-u1').props.children).toBe('Needs attention');
  expect(run.getByTestId('longrun-chip-u2').props.children).toBe('Checked');
  expect(chat().some((m: string) => /^Review finished: 3 checked, 1 need attention\.\n- Case B\.pdf: - The 1,200 dollars/.test(m))).toBe(true);

  // The one that needs attention is opened, shows what is wrong, and is done again.
  rtl.fireEvent.press(run.getByLabelText('Case B.pdf, Needs attention'));
  expect(run.getByTestId('longrun-unit-text').props.children).toMatch(/needs attention: - The 1,200 dollars of interest is not in the document/);
  mockModel.mockClear();
  await rtl.act(async () => { rtl.fireEvent.press(run.getByTestId('longrun-redo-u1')); });
  await flush(rtl);
  await flush(rtl);
  expect(mockModel.mock.calls.some(([, u]) => /Document: Case B/.test(u as string))).toBe(true);
  expect(mockModel.mock.calls.some(([, u]) => /Document: Statute A/.test(u as string) && /Instruction/.test(u as string) && !/Summaries/.test(u as string))).toBe(false); // only that one
  expect(run.getByTestId('longrun-chip-u1').props.children).toBe('Check figures'); // a new summary has no review yet (the scripted AI repeats the made-up figure, so it is flagged again)
});
