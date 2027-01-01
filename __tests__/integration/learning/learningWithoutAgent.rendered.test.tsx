/**
 * Learning mode can run without an agent: pick "No agent", write the lessons, and they are kept with the learning
 * history while the agent list stays untouched. Fakes only the device boundary.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: (global as any).__navigate ?? jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: (global as any).__learnParams ?? {} }),
}));

it('keeps lessons with the learning history (learning is for the default chat), and does not touch any agent', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { LearningScreen } = require('../../../src/screens/LearningScreen');
  const { useAgentStore } = require('../../../src/stores/agentStore');
  const { useLearningStore } = require('../../../src/learning/store');
  const { NO_AGENT } = require('../../../src/learning/agents');

  const agentsBefore = JSON.stringify(useAgentStore.getState().agents);
  const view = rtl.render(React.createElement(LearningScreen));
  expect(view.getByLabelText('Go back').props.accessibilityRole).toBe('button');
  expect(view.getByTestId('learning-reliability-dashboard').props.accessibilityRole).toBe('button');
  expect(view.getByTestId('open-knowledge').props.accessibilityRole).toBe('button');
  rtl.fireEvent.changeText(view.getByPlaceholderText(/None yet/), '- Always give an example');
  expect(useLearningStore.getState().get(NO_AGENT).lessons).toBe('- Always give an example');
  expect(JSON.stringify(useAgentStore.getState().agents)).toBe(agentsBefore);
});

it('shows each report in full with the judge\'s verdict, and chats without an agent use the general lessons', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { LearningScreen } = require('../../../src/screens/LearningScreen');
  const { useLearningStore, blankState } = require('../../../src/learning/store');
  const { NO_AGENT } = require('../../../src/learning/agents');
  const { learnedNote } = require('../../../src/learning/learnedNote');
  const { useAgentStore } = require('../../../src/stores/agentStore');
  useAgentStore.setState({ activeAgentId: null });
  const long = `ANSWER: ${'Boil water for three minutes. '.repeat(120)}`;
  useLearningStore.setState({ state: { [NO_AGENT]: { ...blankState(), lessons: '- Always say the unit',
    reportLog: [{ id: 'a:1', itemId: 'a', q: 'How long to boil water?', text: long, sources: 'WHO note', at: 1, status: 'pass', score: 8, why: 'Matches the source' }] } } });
  const view = rtl.render(React.createElement(LearningScreen));
  expect(view.getByText('How long to boil water?')).toBeTruthy();
  expect(view.getByText(/Legacy judge pass - unverified · 8\/10/)).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('learn-report-a:1'));
  expect(view.getByText(/Judge: Matches the source/)).toBeTruthy();
  expect(view.getByText(/Sources it had/)).toBeTruthy();
  // The general lesson is added only when the turn relates to it (unit), never for unrelated text.
  expect(learnedNote('anything at all')).not.toContain('Always say the unit');
  expect(learnedNote('What unit should I use?')).toContain('Always say the unit');
});

it('each expert learns on its own: adding Taxes does not touch General, and only a chat about taxes gets the Taxes lessons', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { LearningScreen } = require('../../../src/screens/LearningScreen');
  const { useLearningStore, blankState } = require('../../../src/learning/store');
  const { NO_AGENT } = require('../../../src/learning/agents');
  const { learnedNote } = require('../../../src/learning/learnedNote');
  const { useAgentStore } = require('../../../src/stores/agentStore');
  useAgentStore.setState({ activeAgentId: null });
  useLearningStore.setState({ experts: [], state: { [NO_AGENT]: { ...blankState(), lessons: '- General rule' } }, config: {} });

  // Subjects are a list, like Projects: adding one opens its own page.
  const { LearningListScreen } = require('../../../src/screens/LearningListScreen');
  const navigate = jest.fn();
  (global as any).__navigate = navigate;
  const list = rtl.render(React.createElement(LearningListScreen));
  expect(list.getByLabelText('Learning reliability: evidence, mistakes and review').props.accessibilityRole).toBe('button');
  expect(list.getByTestId('new-expert-add').props.accessibilityState).toEqual({ disabled: true });
  rtl.fireEvent.changeText(list.getByTestId('new-expert-input'), 'Taxes');
  expect(list.getByTestId('new-expert-add').props.accessibilityState).toEqual({ disabled: false });
  rtl.fireEvent.press(list.getByTestId('new-expert-add'));
  const taxes = useLearningStore.getState().experts[0];
  expect(taxes.name).toBe('Taxes');
  expect(navigate).toHaveBeenCalledWith('Learning', { agentId: taxes.id });
  list.unmount();
  (global as any).__learnParams = { agentId: taxes.id };
  const view = rtl.render(React.createElement(LearningScreen));
  expect(view.getByTestId('subject-name').props.children).toBe('Taxes');
  rtl.fireEvent.changeText(view.getByPlaceholderText(/None yet/), '- Check the filing deadline');
  rtl.fireEvent.changeText(view.getByPlaceholderText(/Treat wound infections/), 'Personal income tax filing and deductions');

  expect(useLearningStore.getState().get(taxes.id).lessons).toBe('- Check the filing deadline');
  expect(useLearningStore.getState().get(NO_AGENT).lessons).toBe('- General rule'); // General is untouched

  // The Taxes expert is used only when the text is about taxes; its lessons are included then.
  const about = learnedNote('How do I file my taxes this year?');
  expect(about).toContain('expert in Taxes');
  expect(about).toContain('Check the filing deadline');
  // A general lesson is added only when the turn relates to it (rule), and unrelated text gets no lesson at all.
  expect(about).not.toContain('General rule');
  const relatedGeneral = learnedNote('What rule should I use for my taxes filing?');
  expect(relatedGeneral).toContain('General rule');
  expect(relatedGeneral).toContain('Check the filing deadline');
  const other = learnedNote('What is a good pasta recipe?');
  expect(other).toBe('');
  expect(other).not.toContain('General rule');
  expect(other).not.toContain('Check the filing deadline');
});

it('numbers the sources a report used: small raised numbers in the text and a list 1 to 3 when it is opened', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { LearningScreen } = require('../../../src/screens/LearningScreen');
  const { useLearningStore, blankState } = require('../../../src/learning/store');
  const { NO_AGENT } = require('../../../src/learning/agents');
  useLearningStore.setState({ experts: [], config: {}, state: { [NO_AGENT]: { ...blankState(), reportLog: [{
    id: 's:1', itemId: 's', q: 'When is the deadline?', text: 'ANSWER: April 15 [1]. REASONING: the penalty is 5% [3].', sources: '', at: 1, status: 'pass',
    sourceList: [{ n: 1, title: 'IRS deadlines', kind: 'web', url: 'https://irs.example' }, { n: 2, title: 'Tax guide', kind: 'project' }, { n: 3, title: 'Penalties', kind: 'library' }],
  }] } } });
  const view = rtl.render(React.createElement(LearningScreen));
  // Collapsed card shows the source count badge but not the body text.
  expect(view.getByText('3 sources')).toBeTruthy();
  // Expand the report card, then the body text and full source list become visible.
  rtl.fireEvent.press(view.getByTestId('learn-report-s:1'));
  expect(view.getByText(/April 15¹\. REASONING: the penalty is 5%³\./)).toBeTruthy();
  expect(view.getByText(/¹ IRS deadlines \(web\) https:\/\/irs.example/)).toBeTruthy();
  expect(view.getByText(/² Tax guide \(project\)/)).toBeTruthy();
  expect(view.getByText(/³ Penalties \(library\)/)).toBeTruthy();
});

it('folds reports, lessons and activity away, and once teaching has started the task and knowledge base sit behind Change setup', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { LearningScreen } = require('../../../src/screens/LearningScreen');
  const { useLearningStore, blankState } = require('../../../src/learning/store');
  const { NO_AGENT } = require('../../../src/learning/agents');
  const { useAgentStore } = require('../../../src/stores/agentStore');
  useAgentStore.setState({ activeAgentId: null });
  useLearningStore.setState({ state: { [NO_AGENT]: { ...blankState(), round: 2, lessons: '- keep',
    reportLog: [{ id: 'a:1', itemId: 'a', q: 'How long to boil water?', text: 'ANSWER: three minutes', sources: '', at: 1, status: 'pass', score: 8, why: 'ok' }] } } });
  const view = rtl.render(React.createElement(LearningScreen));
  expect(view.getByTestId('setup-locked')).toBeTruthy();
  expect(view.queryByTestId('learn-add-files')).toBeNull();
  rtl.fireEvent.press(view.getByTestId('fold-reports'));
  expect(view.queryByText('How long to boil water?')).toBeNull();
  rtl.fireEvent.press(view.getByTestId('fold-lessons'));
  expect(view.queryByPlaceholderText(/None yet/)).toBeNull();
  rtl.fireEvent.press(view.getByTestId('fold-reports'));
  expect(view.getByText('How long to boil water?')).toBeTruthy();
});

afterEach(() => { delete (global as any).__learnParams; delete (global as any).__navigate; });

it('does not make a second subject with the same name, and an empty one can be deleted from the list', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { LearningListScreen } = require('../../../src/screens/LearningListScreen');
  const { useLearningStore } = require('../../../src/learning/store');
  useLearningStore.setState({ experts: [{ id: 'expert-taxes-aaaa', name: 'Taxes' }, { id: 'expert-taxes-bbbb', name: 'Taxes' }], state: {}, config: {} });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const navigate = jest.fn();
  (global as any).__navigate = navigate;
  const list = rtl.render(React.createElement(LearningListScreen));

  // Typing a name that exists opens that subject instead of adding another.
  rtl.fireEvent.changeText(list.getByTestId('new-expert-input'), ' taxes ');
  rtl.fireEvent.press(list.getByTestId('new-expert-add'));
  expect(useLearningStore.getState().experts).toHaveLength(2);

  // The delete control is a sibling of the card button, so a tap on it never opens the subject.
  navigate.mockClear();
  rtl.fireEvent.press(list.getByTestId('delete-subject-expert-taxes-bbbb'));
  expect(navigate).not.toHaveBeenCalled();
  const buttons = alert.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>;
  rtl.act(() => { buttons.find((b) => b.text === 'Delete')!.onPress!(); });
  expect(useLearningStore.getState().experts.map((e: { id: string }) => e.id)).toEqual(['expert-taxes-aaaa']);
  rtl.fireEvent.press(list.getByTestId('subject-expert-taxes-aaaa'));
  expect(navigate).toHaveBeenCalledWith('Learning', { agentId: 'expert-taxes-aaaa' });
});
