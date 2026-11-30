/**
 * The Reviewer lab: change what the three reviewers are told, score it against the current instructions on ten known cases, and keep it only
 * if it is really better. Real screen, scoring, history and saved prompts; the model is the only fake: it reads carefully only when the
 * instructions it is given contain "READ SLOWLY.".
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('../../src/services/llm', () => ({
  llmService: {
    isModelLoaded: () => true, isCurrentlyGenerating: () => false, getPerformanceSettings: () => ({ contextLength: 8192 }),
    generateResponse: async (messages: Array<{ content: string }>) => mockModel(messages[0].content, messages[1].content),
  },
}));
jest.mock('../../src/services/activeModelService', () => ({ activeModelService: { loadTextModel: jest.fn() } }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), useRoute: () => ({ params: {} }) }));

const SUPPORTED = 'VERDICT: SUPPORTED\nREASON: Matches the original.\nMISSING: none\nCONFIDENCE: 0.9';
const PARTIAL = 'VERDICT: PARTIAL\nREASON: Part is not in the original.\nMISSING: a limit\nCONFIDENCE: 0.9';
const UNSUPPORTED = 'VERDICT: UNSUPPORTED\nREASON: The original says otherwise.\nMISSING: none\nCONFIDENCE: 0.9';
let mockAlwaysLazy = false;
function mockModel(system: string, user: string): string {
  if (mockAlwaysLazy || !system.includes('READ SLOWLY.')) return SUPPORTED;
  const c = require('../../src/knowledge/goldSet').GOLD_CASES.find((x: { finding: string }) => user.includes(`FINDING: ${x.finding}`));
  return !c || c.expected === 'approve' ? SUPPORTED : c.expected === 'reject' ? UNSUPPORTED : PARTIAL;
}

beforeEach(() => { jest.resetModules(); mockAlwaysLazy = false; installNativeBoundary({ fs: true }); });

function open() {
  const rtl = requireRTL();
  const React = require('react');
  return { rtl, React, view: rtl.render(React.createElement(require('../../src/knowledge/ReviewerLabScreen').ReviewerLabScreen)), prompts: require('../../src/knowledge/reviewerPrompts') };
}
const slowly = (rtl: any, view: any) => { for (const id of ['claims', 'scope', 'skeptic']) rtl.fireEvent.changeText(view.getByTestId(`lab-input-${id}`), `${view.getByTestId(`lab-input-${id}`).props.value}\nREAD SLOWLY.`); };

it('scores a better set of instructions, keeps it on a tap, and every audit then uses it; the built-in ones can be put back', async () => {
  const { rtl, view, prompts } = open();
  expect(view.getByTestId('lab-try').props.accessibilityState?.disabled).toBe(true); // nothing changed yet
  slowly(rtl, view);
  rtl.fireEvent.press(view.getByTestId('lab-try'));
  const result = await rtl.waitFor(() => view.getByTestId('lab-result'), { timeout: 20000 });
  expect(rtl.within(result).queryByText('Better: keep it?')).toBeTruthy();
  expect(rtl.within(result).queryByText(/Better by .* against noise of .*no more false approvals/)).toBeTruthy();
  expect(rtl.within(result).queryByText('Wrongly approved: 5 before, 0 after, out of 10 cases.')).toBeTruthy();
  expect(prompts.activeSystems().claims).not.toContain('READ SLOWLY.'); // trying is not keeping

  rtl.fireEvent.press(view.getByTestId('lab-keep'));
  expect(prompts.activeSystems().claims).toContain('READ SLOWLY.');
  expect(prompts.activeSystems().skeptic).toContain('READ SLOWLY.');
  expect(view.getByTestId('lab-custom')).toBeTruthy();
  // The audit's own judgement now uses them: a lazy model's answers no longer approve everything.
  const judged = await require('../../src/knowledge/audit').judgeFinding({ finding: 'Every taxpayer must file by April 15 under the Example Act.', uncertainty: '', evidence: [{ quote: 'gets until June 15 instead of April 15' }] }, [{ text: 'A taxpayer who files from outside the country gets until June 15 instead of April 15.', page: 1, pageEnd: 1 }], { ask: async (system: string) => (system.includes('READ SLOWLY.') ? PARTIAL : SUPPORTED), strict: true });
  expect(judged.decision).toBe('needs-review');

  rtl.fireEvent.press(view.getByTestId('lab-reset'));
  expect(prompts.activeSystems().claims).not.toContain('READ SLOWLY.');
  expect(view.queryByTestId('lab-custom')).toBeNull();
});

it('says a change is not better, and does not offer to keep it, when it does not beat the noise', async () => {
  mockAlwaysLazy = true;
  const { rtl, view, prompts } = open();
  slowly(rtl, view);
  rtl.fireEvent.press(view.getByTestId('lab-try'));
  const result = await rtl.waitFor(() => view.getByTestId('lab-result'), { timeout: 20000 });
  expect(rtl.within(result).queryByText('Not better, so not kept.')).toBeTruthy();
  expect(rtl.within(result).queryByText(/The gain \(0\.00\) is not bigger than the noise/)).toBeTruthy();
  expect(view.queryByTestId('lab-keep')).toBeNull();
  expect(Object.keys(prompts.useReviewerPrompts.getState().custom)).toHaveLength(0);
});

it('will not try instructions that drop the reply lines the panel reads', () => {
  const { rtl, view } = open();
  rtl.fireEvent.changeText(view.getByTestId('lab-input-scope'), 'Be careful about scope. Answer in one word.');
  expect(rtl.within(view.getByTestId('lab-format-warning')).queryByText(/Scope reviewer must keep the reply lines/)).toBeTruthy();
  expect(view.getByTestId('lab-try').props.accessibilityState?.disabled).toBe(true);
});

it('offers Stop while the reviewers are being scored, and not otherwise', () => {
  const { rtl, view } = open();
  expect(view.queryByTestId('lab-stop')).toBeNull();
  const status = require('../../src/knowledge/controller').useKnowledgeStatus;
  rtl.act(() => { status.setState({ testingReviewer: true }); });
  expect(view.getByTestId('lab-stop')).toBeTruthy();
  rtl.act(() => { status.setState({ testingReviewer: false }); });
  expect(view.queryByTestId('lab-stop')).toBeNull();
});

