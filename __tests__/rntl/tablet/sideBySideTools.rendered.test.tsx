/**
 * Side-by-side tools with no chat (addendum part 4): on a tablet or unfolded foldable a document, table, calculator or
 * code sandbox can have a second resource open beside it. The screen in front keeps its state while something opens,
 * closes, or the device folds and turns. Phones open everything full screen, as before.
 */
import React from 'react';
import { Text, TextInput, View } from 'react-native';
import { render, fireEvent, act } from '@testing-library/react-native';
import { useWindowInfo } from '../../../src/design/windowInfo';
import { resetWorkspace, openBeside, useWorkspace } from '../../../src/tablet/workspaceStore';
import { withBeside } from '../../../src/tablet/TabletChatRoute';
import type { FoldFeature } from '../../../src/design/shell';
import { resetStores } from '../../utils/testHelpers';
import { registerWidget, useWidgetInstances, WidgetFrame, presentWidget } from '../../../src/widgets/host';
import { CALCULATOR_WIDGET } from '../../../src/widgets/host/builtin/CalculatorWidget';

beforeAll(() => registerWidget(CALCULATOR_WIDGET));

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
    useRoute: () => ({ key: 'doc-1', name: 'DocumentPreview', params: {} }),
    useFocusEffect: jest.fn(),
    useIsFocused: () => true,
  };
});
jest.mock('../../../src/database/DatabaseScreen', () => {
  const { createElement } = require('react');
  const { Text: T } = require('react-native');
  return { DatabaseScreen: () => createElement(T, { testID: 'beside-table' }, 'table') };
});
jest.mock('../../../src/screens/FieldCalcScreen', () => {
  const { createElement } = require('react');
  const { Text: T } = require('react-native');
  return { FieldCalcScreen: () => createElement(T, { testID: 'beside-calculator' }, 'calculator') };
});

let mounts = 0;
const Editor: React.FC = () => {
  React.useEffect(() => { mounts += 1; }, []);
  const [text, setText] = React.useState('');
  return <View><Text>Document</Text><TextInput testID="doc-edit" value={text} onChangeText={setText} /></View>;
};
const DocumentRoute = withBeside(Editor, 'documentPreview');

let width = 1280;
let height = 800;
const book = (left: number): FoldFeature => ({ state: 'halfOpened', orientation: 'vertical', isSeparating: true, bounds: { left, top: 0, width: 0, height } });
const shownStyle = (node: any) => (Array.isArray(node.props.style) ? Object.assign({}, ...node.props.style.filter(Boolean)) : node.props.style);
const visible = (view: ReturnType<typeof render>, id: string) => shownStyle(view.getByTestId(`documentPreview-route-${id}`, { includeHiddenElements: true }))?.display !== 'none';

describe('side-by-side tools on tablets and foldables', () => {
  beforeEach(() => {
    resetStores();
    resetWorkspace();
    mounts = 0; width = 1280; height = 800;
    useWindowInfo.setState({ folds: [] });
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockImplementation(() => ({ width, height, scale: 2, fontScale: 1 }));
  });

  it('a document opens a table beside it with the Open beside button, and keeps what was typed', () => {
    const view = render(<DocumentRoute />);
    fireEvent.changeText(view.getByTestId('doc-edit'), 'unsaved paragraph');
    fireEvent.press(view.getByTestId('open-beside'));
    fireEvent.press(view.getByTestId('beside-choice-Database'));
    expect(view.getByTestId('beside-table')).toBeTruthy();
    expect(visible(view, 'main') && visible(view, 'context')).toBe(true);
    expect(view.getByTestId('doc-edit').props.value).toBe('unsaved paragraph');
    fireEvent.press(view.getByTestId('context-close'));
    expect(visible(view, 'context')).toBe(false);
    expect(mounts).toBe(1);
  });

  it('what is open beside stays through folding to the cover screen and unfolding again', () => {
    const view = render(<DocumentRoute />);
    fireEvent.changeText(view.getByTestId('doc-edit'), 'draft');
    act(() => { openBeside('FieldCalc'); });
    width = 360; height = 780; view.rerender(<DocumentRoute />); // cover screen: one pane
    width = 830; height = 690; act(() => { useWindowInfo.setState({ folds: [book(415)] }); }); view.rerender(<DocumentRoute />);
    expect(visible(view, 'main') && visible(view, 'context')).toBe(true); // book posture: document left, calculator right
    expect(view.getByTestId('beside-calculator', { includeHiddenElements: true })).toBeTruthy();
    expect(view.getByTestId('doc-edit', { includeHiddenElements: true }).props.value).toBe('draft');
    expect(mounts).toBe(1);
  });

  it('what is open beside belongs to that screen and closes when the screen does', () => {
    const view = render(<DocumentRoute />);
    act(() => { openBeside('FieldCalc'); });
    expect(Object.keys(useWorkspace.getState().besides)).toHaveLength(1);
    view.unmount();
    expect(useWorkspace.getState().besides).toEqual({});
  });

  it('a widget from the shared host opens beside, as the same instance as its inline card', () => {
    useWidgetInstances.setState({ instances: {}, favorites: [], recent: [] });
    const view = render(<DocumentRoute />);
    fireEvent.press(view.getByTestId('open-beside'));
    fireEvent.press(view.getByTestId('beside-widget-calculator'));
    const [id] = Object.keys(useWidgetInstances.getState().instances);
    fireEvent.press(view.getByTestId('calc-key-7'));
    const card = render(<WidgetFrame instanceId={id} presentation="inline" />);
    expect(card.getByTestId('calc-entry').props.children).toBe('7');
    // Open larger on a card goes to the side panel while one can show it, and to its own screen on a phone.
    const nav = jest.fn();
    expect(presentWidget(useWidgetInstances.getState().instances[id], nav)).toBe('workspace');
    view.unmount();
    expect(presentWidget(useWidgetInstances.getState().instances[id], nav)).toBe('standalone');
    expect(nav).toHaveBeenCalledWith('Widget', { instanceId: id });
  });

  it('a phone shows no Open beside button and opens tools full screen', () => {
    width = 390; height = 844;
    const view = render(<DocumentRoute />);
    expect(view.queryByTestId('open-beside')).toBeNull();
    expect(openBeside('FieldCalc')).not.toBe('beside');
  });
});
