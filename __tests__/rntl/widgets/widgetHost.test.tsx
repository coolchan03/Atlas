import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { registerWidget, searchWidgets, useWidgetInstances, WidgetFrame, setWorkspacePresenter, presentWidget, pinnedIn, placedIn } from '../../../src/widgets/host';
import { CALCULATOR_WIDGET, pressKey } from '../../../src/widgets/host/builtin/CalculatorWidget';
import { runWidgetTool } from '../../../src/widgets/host/widgetTool';
import { confirmDiscard, unsavedItems, useUnsaved } from '../../../src/shell/unsavedChanges';

beforeAll(() => registerWidget(CALCULATOR_WIDGET));
beforeEach(() => { useWidgetInstances.setState({ instances: {}, favorites: [], recent: [] }); useUnsaved.setState({ sources: {} }); setWorkspacePresenter(undefined); setWorkspacePresenter(undefined, 'desktop'); setWorkspacePresenter(undefined, 'tablet'); });

describe('widget host', () => {
  it('the calculator works through its own keys, no AI', () => {
    let s = { entry: '', tape: [] as string[] };
    for (const k of ['1', '2', '*', '(', '3', '+', '4', ')', '=']) s = pressKey(s, k);
    expect(s.entry).toBe('84');
    expect(s.tape[0]).toBe('12*(3+4) = 84');
  });

  it('inline and standalone presentations share one state', () => {
    const id = useWidgetInstances.getState().open('calculator', { place: 'home' });
    const view = render(<>
      <WidgetFrame instanceId={id} presentation="inline" />
      <WidgetFrame instanceId={id} presentation="standalone" />
    </>);
    fireEvent.press(view.getAllByTestId('calc-key-7')[0]);
    fireEvent.press(view.getAllByTestId('calc-key-8')[1]);
    expect(useWidgetInstances.getState().instances[id].state).toMatchObject({ entry: '78' });
    expect(view.getAllByTestId('calc-entry').map((e) => e.props.children)).toEqual(['78', '78']);
  });

  it('expanding reuses the same instance: a workspace presenter wins on wide screens, the screen otherwise', () => {
    const id = useWidgetInstances.getState().open('calculator');
    const inst = useWidgetInstances.getState().instances[id];
    const nav = jest.fn();
    expect(presentWidget(inst, nav)).toBe('standalone');
    expect(nav).toHaveBeenCalledWith('Widget', { instanceId: id });
    const tabs: string[] = [];
    setWorkspacePresenter((i) => { tabs.push(i.id); return true; });
    expect(presentWidget(inst, nav)).toBe('workspace');
    expect(tabs).toEqual([id]);
    expect(Object.keys(useWidgetInstances.getState().instances)).toHaveLength(1);
  });

  it('keeps one presenter per shell, so the desktop and tablet shells never replace each other', () => {
    const id = useWidgetInstances.getState().open('calculator');
    const inst = useWidgetInstances.getState().instances[id];
    const shown: string[] = [];
    setWorkspacePresenter(() => false, 'desktop');
    setWorkspacePresenter(() => { shown.push('tablet'); return true; }, 'tablet');
    expect(presentWidget(inst, jest.fn())).toBe('workspace');
    setWorkspacePresenter(() => { shown.push('desktop'); return true; }, 'desktop');
    presentWidget(inst, jest.fn());
    expect(shown).toEqual(['tablet', 'desktop']);
    setWorkspacePresenter(undefined, 'desktop');
    setWorkspacePresenter(undefined, 'tablet');
    expect(presentWidget(inst, jest.fn())).toBe('standalone');
  });

  it('pins, folds, reopens and keeps recents and favorites', () => {
    const store = useWidgetInstances.getState();
    const id = store.open('calculator');
    store.setPinned(id, true, 'project:p1');
    expect(pinnedIn(useWidgetInstances.getState().instances, 'project:p1').map((i) => i.id)).toEqual([id]);
    store.move(id, 'home');
    expect(pinnedIn(useWidgetInstances.getState().instances, 'home')).toHaveLength(1);
    store.setCollapsed(id, true);
    const view = render(<WidgetFrame instanceId={id} presentation="inline" />);
    expect(view.queryByTestId('calc-entry')).toBeNull();
    expect(useWidgetInstances.getState().open('calculator', { instanceId: id })).toBe(id);
    useWidgetInstances.getState().toggleFavorite('calculator');
    expect(useWidgetInstances.getState()).toMatchObject({ favorites: ['calculator'], recent: ['calculator'] });
    expect(searchWidgets('tape').map((w) => w.id)).toContain('calculator');
  });

  it('closing a widget with unsaved edits asks first, and Keep editing keeps it', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const id = useWidgetInstances.getState().open('calculator');
    useWidgetInstances.getState().setState(id, { entry: '5', tape: [] }, true);
    const view = render(<WidgetFrame instanceId={id} presentation="inline" />);
    fireEvent.press(view.getByTestId('widget-close'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(useWidgetInstances.getState().instances[id]).toBeTruthy();
    const discard = (alert.mock.calls[0][2] as any[]).find((b) => b.text === 'Discard changes');
    discard.onPress();
    expect(useWidgetInstances.getState().instances[id]).toBeUndefined();
    alert.mockRestore();
  });

  it('a project switch goes ahead at once when nothing is unsaved, and names reported editors when something is', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const go = jest.fn();
    confirmDiscard({ proceed: go });
    expect(go).toHaveBeenCalledTimes(1);
    useUnsaved.getState().markUnsaved('doc:1', 'Budget.xlsx');
    expect(unsavedItems().map((i) => i.label)).toEqual(['Budget.xlsx']);
    confirmDiscard({ proceed: go, action: 'Switch projects' });
    expect(go).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][1]).toContain('Budget.xlsx');
    alert.mockRestore();
  });

  it('names an edited library file once, not again as its open editor', () => {
    const id = useWidgetInstances.getState().open('calculator', { state: { artifactId: 'a1' } });
    useWidgetInstances.getState().setState(id, { artifactId: 'a1', entry: '1' }, true);
    useUnsaved.getState().markUnsaved('artifact:a1', 'Notes.md');
    expect(unsavedItems().map((i) => i.label)).toEqual(['Notes.md']);
    useUnsaved.getState().clearUnsaved('artifact:a1');
    expect(unsavedItems()).toHaveLength(1);
  });

  it('agents can open a compatible widget in the chat with a starting value, never with junk', () => {
    expect(runWidgetTool({ action: 'list' })).toContain('calculator');
    expect(runWidgetTool({ action: 'open', widget: 'calculator', input: '2+2' }, { conversationId: 'c1' })).toContain('Opened Calculator');
    const [inst] = placedIn(useWidgetInstances.getState().instances, 'chat:c1');
    expect(inst.state).toMatchObject({ entry: '2+2' });
    runWidgetTool({ action: 'open', widget: 'calculator', input: 'rm -rf' }, { conversationId: 'c2' });
    expect(placedIn(useWidgetInstances.getState().instances, 'chat:c2')[0].state).toMatchObject({ entry: '' });
    expect(runWidgetTool({ action: 'open', widget: 'nope' })).toContain('no tool');
  });
});

describe('widget host audit fixes', () => {
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { capInstances, INSTANCE_MAX } = require('../../../src/widgets/host/instances');
  beforeEach(() => useWidgetInstances.setState({ instances: {}, favorites: [], recent: [] }));

  it('pinning a chat widget keeps it in the chat, and unpinning does not move it', () => {
    const store = useWidgetInstances.getState();
    const id = store.open('calculator', { place: 'chat:c1' });
    store.setPinned(id, true, 'home');
    expect(pinnedIn(useWidgetInstances.getState().instances, 'home')).toHaveLength(1);
    expect(placedIn(useWidgetInstances.getState().instances, 'chat:c1')).toHaveLength(1);
    store.setPinned(id, false);
    expect(useWidgetInstances.getState().instances[id].place).toBe('chat:c1');
  });

  it('discarding a pinned widget resets it instead of keeping the unsaved edits', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const store = useWidgetInstances.getState();
    const id = store.open('calculator');
    store.setPinned(id, true, 'home');
    store.setState(id, { entry: '5', tape: [] }, true);
    const view = render(<WidgetFrame instanceId={id} presentation="inline" />);
    fireEvent.press(view.getByTestId('widget-close'));
    (alert.mock.calls[0][2] as any[]).find((b) => b.text === 'Discard changes').onPress();
    const inst = useWidgetInstances.getState().instances[id];
    expect(inst).toMatchObject({ pinned: true, dirty: false });
    expect((inst.state as any).entry).not.toBe('5');
    alert.mockRestore();
  });

  it('a widget opened in a temporary private chat is never written to disk', () => {
    useChatStore.setState({ conversations: [{ id: 'priv', title: 'x', messages: [], isPrivate: true, createdAt: '', updatedAt: '' }] });
    runWidgetTool({ action: 'open', widget: 'calculator', input: '2+2' }, { conversationId: 'priv' });
    const opts = (useWidgetInstances as any).persist.getOptions();
    const saved = opts.partialize(useWidgetInstances.getState());
    expect(Object.keys(useWidgetInstances.getState().instances)).toHaveLength(1);
    expect(Object.keys(saved.instances)).toHaveLength(0);
  });

  it('keeps at most INSTANCE_MAX unpinned instances, dropping the oldest clean ones', () => {
    const all: Record<string, any> = {};
    for (let i = 0; i < INSTANCE_MAX + 3; i++) all[`w${i}`] = { id: `w${i}`, widgetId: 'calculator', pinned: i === 0, dirty: i === 1, openedAt: i, updatedAt: i };
    const kept = capInstances(all);
    expect(Object.values(kept).filter((i: any) => !i.pinned)).toHaveLength(INSTANCE_MAX);
    expect(kept.w0).toBeTruthy();
    expect(kept.w1).toBeTruthy();
    expect(kept.w2).toBeUndefined();
  });
});
