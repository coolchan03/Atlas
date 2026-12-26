/** Teach the AI shows per-role thinking controls, saves them, and surfaces unsupported models. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));

it('saves independent effort and budget per role, leaves other roles off, and labels LiteRT as unsupported', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { LearningScreen } = require('../../../src/screens/LearningScreen');
  const { useLearningStore } = require('../../../src/learning/store');
  const { useAppStore } = require('../../../src/stores/appStore');
  const { NO_AGENT } = require('../../../src/learning/agents');

  useLearningStore.setState({ experts: [], config: {}, state: {}, events: [] });
  useAppStore.setState({
    downloadedModels: [{ id: 'lite-1', name: 'Lite model', engine: 'litert' }],
    activeModelId: 'lite-1', loadedTextModelId: 'lite-1',
  });
  const view = rtl.render(React.createElement(LearningScreen));
  rtl.fireEvent.press(view.getByTestId('learning-advanced'));
  expect(view.getByTestId('learning-thinking-panel')).toBeTruthy();
  expect(view.getByTestId('learning-thinking-learner-support').props.children).toMatch(/LiteRT models do not expose/);

  rtl.fireEvent.press(view.getByTestId('learning-thinking-judge-high'));
  expect(useLearningStore.getState().getConfig(NO_AGENT).judgeThinking).toEqual({ effort: 'high', budgetTokens: 1024 });
  expect(useLearningStore.getState().getConfig(NO_AGENT).learnerThinking).toBeUndefined();

  const budget = view.getByTestId('learning-thinking-judge-budget');
  rtl.fireEvent.changeText(budget, '2048');
  rtl.fireEvent(budget, 'blur');
  expect(useLearningStore.getState().getConfig(NO_AGENT).judgeThinking).toEqual({ effort: 'high', budgetTokens: 2048 });

  rtl.fireEvent.press(view.getByTestId('learning-thinking-manager-low'));
  expect(useLearningStore.getState().getConfig(NO_AGENT).managerThinking).toEqual({ effort: 'low', budgetTokens: 1024 });
  expect(useLearningStore.getState().getConfig(NO_AGENT).judgeThinking).toEqual({ effort: 'high', budgetTokens: 2048 });

  rtl.fireEvent.press(view.getByTestId('learning-thinking-judge-off'));
  expect(useLearningStore.getState().getConfig(NO_AGENT).judgeThinking).toEqual({ effort: 'off', budgetTokens: 2048 });
  expect(view.queryByTestId('learning-thinking-judge-budget')).toBeNull();
  view.unmount();
});
