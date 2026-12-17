/**
 * Contextual assistant on tablets and foldables (addendum part 11): ask about what is selected in a code or table
 * screen. Only the selection goes into the message box, nothing is sent until Send, and the screen's own controls need
 * no model.
 */
import React from 'react';
import { Text } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { useWindowInfo } from '../../../src/design/windowInfo';
import { resetWorkspace, useWorkspace } from '../../../src/tablet/workspaceStore';
import { withBeside } from '../../../src/tablet/TabletChatRoute';
import { askDraft, ASK_LIMIT, rowsSelection, ROWS_LIMIT, useAskSelections } from '../../../src/tablet/askAbout';
import { CodeSandboxScreen } from '../../../src/screens/CodeSandboxScreen';
import { resetStores } from '../../utils/testHelpers';

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
    useRoute: () => ({ key: 'sandbox-1', name: 'CodeSandbox', params: {} }),
    useFocusEffect: jest.fn(),
    useIsFocused: () => true,
  };
});
jest.mock('../../../src/screens/ChatScreen', () => {
  const { createElement } = require('react');
  const { Text: T } = require('react-native');
  return { ChatScreen: ({ route }: any) => createElement(T, { testID: 'beside-chat-starter' }, route?.params?.starter ?? '') };
});
const mockRun = jest.fn(async (_code: string) => ({ ok: true, output: '3' }));
jest.mock('../../../src/services/sandbox/codeSandbox', () => ({ codeSandbox: { run: (code: string) => mockRun(code) } }));

const Sandbox = withBeside(CodeSandboxScreen, 'codeSandbox');
let width = 1280;

describe('ask about the selection beside the work', () => {
  beforeEach(() => {
    resetStores();
    resetWorkspace();
    mockRun.mockClear();
    useAskSelections.setState({ byHost: {} });
    width = 1280;
    useWindowInfo.setState({ folds: [] });
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockImplementation(() => ({ width, height: 800, scale: 2, fontScale: 1 }));
  });

  it('puts only the selected code in the message box, and sends nothing', () => {
    const view = render(<Sandbox />);
    const input = view.getByTestId('code-sandbox-input');
    fireEvent.changeText(input, 'const secret = 1;\nconst total = 1 + 2;\nconsole.log(total);');
    fireEvent(input, 'selectionChange', { nativeEvent: { selection: { start: 18, end: 38 } } });
    fireEvent.press(view.getByTestId('open-beside'));
    fireEvent.press(view.getByTestId('beside-ask-selection'));
    const starter = String(view.getByTestId('beside-chat-starter').props.children);
    expect(starter).toContain('const total = 1 + 2;');
    expect(starter).not.toContain('secret');
    expect(Object.values(useWorkspace.getState().besides)[0]).toMatchObject({ screen: 'Chat' });
    expect(mockRun).not.toHaveBeenCalled();
  });

  it('running code uses the sandbox, not a model, and the ask then carries its output', async () => {
    const view = render(<Sandbox />);
    fireEvent.changeText(view.getByTestId('code-sandbox-input'), 'console.log(1 + 2)');
    fireEvent.press(view.getByTestId('code-sandbox-run'));
    await view.findByTestId('code-sandbox-output');
    expect(mockRun).toHaveBeenCalledWith('console.log(1 + 2)');
    const sel = Object.values(useAskSelections.getState().byHost)[0];
    expect(sel.label).toBe('this code');
    expect(sel.text).toContain('// 3');
  });

  it('on a phone nothing is reported and there is no side panel', () => {
    width = 390;
    const view = render(<Sandbox />);
    fireEvent.changeText(view.getByTestId('code-sandbox-input'), 'console.log(1)');
    expect(view.queryByTestId('open-beside')).toBeNull();
    expect(useAskSelections.getState().byHost).toEqual({});
    expect(view.getByText('Code sandbox')).toBeTruthy();
  });

  it('cuts long selections and table rows instead of sending everything', () => {
    const long = askDraft({ kind: 'text', label: 'this page', text: 'x'.repeat(ASK_LIMIT + 500) });
    expect(long.length).toBeLessThan(ASK_LIMIT + 200);
    expect(long).toContain('Only the first');
    const rows = Array.from({ length: ROWS_LIMIT + 30 }, (_, i) => [i, `name ${i}`]);
    const sel = rowsSelection(['id', 'name'], rows, 'orders')!;
    expect(sel.label).toBe(`${ROWS_LIMIT} rows of orders`);
    expect(sel.text).toContain('30 more rows not included');
    expect(sel.text).not.toContain(`name ${ROWS_LIMIT + 1}`);
  });
});
void Text;
