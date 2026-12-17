/**
 * The side panel's safety rules: "Ask about" reuses an open chat instead of mounting a second chat screen, a PIN-locked
 * project's documents stay hidden, closing or replacing a panel with unsaved work asks first, and the widget presenter
 * is only installed for tablet and foldable layouts (the Windows shell keeps its own).
 */
import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, act } from '@testing-library/react-native';
import { useWindowInfo } from '../../../src/design/windowInfo';
import { resetWorkspace, useWorkspace, openBeside } from '../../../src/tablet/workspaceStore';
import { withBeside } from '../../../src/tablet/TabletChatRoute';
import { useAskSelections } from '../../../src/tablet/askAbout';
import { CodeSandboxScreen } from '../../../src/screens/CodeSandboxScreen';
import { useQuoteDraft } from '../../../src/utils/quoteDraft';
import { useProjectStore } from '../../../src/stores';
import { useUnsaved } from '../../../src/shell/unsavedChanges';
import { registerWidget, useWidgetInstances, presentWidget } from '../../../src/widgets/host';
import { CALCULATOR_WIDGET } from '../../../src/widgets/host/builtin/CalculatorWidget';
import { resetStores } from '../../utils/testHelpers';

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
    useRoute: () => ({ key: 'r1', name: 'CodeSandbox', params: {} }),
    useFocusEffect: jest.fn(),
    useIsFocused: () => true,
  };
});
jest.mock('../../../src/utils/navigationRef', () => ({ navigationRef: { navigate: jest.fn(), isReady: () => true } }));
jest.mock('../../../src/screens/ChatScreen', () => {
  const { createElement } = require('react');
  const { Text: T } = require('react-native');
  return { ChatScreen: () => createElement(T, { testID: 'beside-chat' }, 'chat') };
});
jest.mock('../../../src/components/TabletDocumentPane', () => {
  const { createElement } = require('react');
  const { Text: T } = require('react-native');
  return { DocumentReader: () => createElement(T, { testID: 'document-reader' }, 'docs'), TabletDocumentPane: ({ children }: any) => children };
});

beforeAll(() => registerWidget(CALCULATOR_WIDGET));
const navigate = () => require('../../../src/utils/navigationRef').navigationRef.navigate as jest.Mock;
const Sandbox = withBeside(CodeSandboxScreen, 'codeSandbox');
const Doc = withBeside(() => null, 'doc');

describe('side panel safety', () => {
  beforeEach(() => {
    resetStores();
    resetWorkspace();
    useAskSelections.setState({ byHost: {} });
    useUnsaved.setState({ sources: {} });
    useQuoteDraft.setState({ text: '', conversationId: null });
    navigate().mockClear();
    useWindowInfo.setState({ folds: [] });
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockImplementation(() => ({ width: 1280, height: 800, scale: 2, fontScale: 1 }));
  });

  it('"Ask about" reuses the chat this tool was opened from: no second chat screen, the selection goes into its box', () => {
    const stop = useWorkspace.getState().countChat('route');
    const view = render(<Sandbox />);
    fireEvent.changeText(view.getByTestId('code-sandbox-input'), 'const total = 1 + 2;');
    fireEvent.press(view.getByTestId('open-beside'));
    expect(view.queryByTestId('beside-choice-Chat')).toBeNull();
    fireEvent.press(view.getByTestId('beside-ask-selection'));
    expect(view.queryByTestId('beside-chat')).toBeNull();
    expect(Object.values(useWorkspace.getState().besides)).toEqual([]);
    expect(useQuoteDraft.getState().text).toContain('const total = 1 + 2;');
    expect(navigate()).toHaveBeenCalledWith('Chat', undefined);
    stop();
  });

  it('with no chat open, the assistant opens beside, and only one chat is ever mounted', () => {
    const view = render(<Sandbox />);
    fireEvent.changeText(view.getByTestId('code-sandbox-input'), 'const a = 1;');
    fireEvent.press(view.getByTestId('open-beside'));
    fireEvent.press(view.getByTestId('beside-ask-selection'));
    expect(view.getAllByTestId('beside-chat')).toHaveLength(1);
    expect(useWorkspace.getState().chatMounts.beside).toBe(1);
  });

  it('a PIN-locked project keeps its documents out of the side panel', () => {
    useProjectStore.setState({ projects: [{ id: 'locked', name: 'Books', pinVerifier: 'v', protectedBlob: 'sealed' } as any] });
    const view = render(<Doc />);
    act(() => { openBeside('ProjectDocuments', { projectId: 'locked' }, 'Project documents'); });
    expect(view.getByTestId('context-locked')).toBeTruthy();
    expect(view.queryByTestId('document-reader')).toBeNull();
  });

  it('closing or replacing a side panel with unsaved code asks first', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = render(<Doc />);
    act(() => { openBeside('CodeSandbox'); });
    fireEvent.changeText(view.getByTestId('code-sandbox-input'), 'let unsaved = true;');
    fireEvent.press(view.getByTestId('context-close'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(Object.values(useWorkspace.getState().besides)[0]).toMatchObject({ screen: 'CodeSandbox' });
    act(() => { openBeside('FieldCalc'); });
    expect(alert).toHaveBeenCalledTimes(2);
    expect(Object.values(useWorkspace.getState().besides)[0]).toMatchObject({ screen: 'CodeSandbox' });
    const discard = (alert.mock.calls[1][2] as any[]).find((b) => b.style === 'destructive');
    act(() => { discard.onPress(); });
    expect(Object.values(useWorkspace.getState().besides)[0]).toMatchObject({ screen: 'FieldCalc' });
    alert.mockRestore();
  });

  it('the widget presenter is installed for tablet and foldable layouts only', () => {
    const id = useWidgetInstances.getState().open('calculator');
    const inst = useWidgetInstances.getState().instances[id];
    const nav = jest.fn();
    const offDesktop = useWorkspace.getState().registerBesideHost('desk', 'desktop');
    expect(presentWidget(inst, nav)).toBe('standalone');
    const offFold = useWorkspace.getState().registerBesideHost('fold', 'foldable');
    expect(presentWidget(inst, nav)).toBe('workspace');
    offFold(); offDesktop();
    expect(presentWidget(inst, nav)).toBe('standalone');
  });
});
