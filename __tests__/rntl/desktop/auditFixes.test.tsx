/**
 * Fixes from the desktop audit: restored tabs wait for saved chats to load, the assistant never mounts a second chat screen,
 * closing several tabs or reaching the tab limit never drops unsaved work, and Ctrl+J quotes a selection inside a text box.
 */
import React from 'react';
import { Alert, Dimensions, Platform, Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { WideNavLayout } from '../../../src/navigation/WideNavLayout';
import { useDesktopLayout } from '../../../src/windowsHost/desktopLayout';
import { useShellPrefs } from '../../../src/design/shellPrefs';
import { useChatStore } from '../../../src/stores/chatStore';
import { closeOtherTabs, closeTabsToRight, openBeside, selectedText } from '../../../src/windowsHost/workspaceActions';
import { MAX_TABS, type WorkspaceTab } from '../../../src/windowsHost/workspaceTabs';
import { navigationRef } from '../../../src/utils/navigationRef';
import { useUnsaved } from '../../../src/shell/unsavedChanges';

const originalOS = Platform.OS;
const doc = (id: string): WorkspaceTab => ({ kind: 'document', id, params: { projectId: 'p', docId: Number(id.split('/')[1]) } });
type Hydration = { hasHydrated: () => boolean; onFinishHydration: (fn: () => void) => () => void };

beforeEach(() => {
  useShellPrefs.setState({ sidebarCollapsed: false, inspectorOpen: false });
  useDesktopLayout.setState({ tabs: [], activeTabKey: null, split: null, closedTabs: [], assistantFor: null });
  useUnsaved.setState({ sources: {} });
});
afterEach(() => {
  Platform.OS = originalOS;
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  delete (globalThis as { document?: unknown }).document;
  jest.restoreAllMocks();
});

it('keeps restored chat tabs until the saved chats have loaded, then closes only the ones that are gone', () => {
  Platform.OS = 'web';
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 1600, height: 900, scale: 1, fontScale: 1 });
  jest.spyOn(navigationRef, 'isReady').mockReturnValue(false);
  const persist = (useChatStore as unknown as { persist: Hydration }).persist;
  let loaded = false;
  let finish = () => undefined as void;
  jest.spyOn(persist, 'hasHydrated').mockImplementation(() => loaded);
  jest.spyOn(persist, 'onFinishHydration').mockImplementation((fn) => { finish = fn; return () => undefined; });
  useChatStore.setState({ conversations: [] });
  useDesktopLayout.setState({ tabs: [{ kind: 'chat', id: 'c1' }, { kind: 'chat', id: 'c2' }], activeTabKey: 'chat:c1' });
  const screen = render(<WideNavLayout enabled><Text>main</Text></WideNavLayout>);
  expect(useDesktopLayout.getState().tabs).toHaveLength(2);
  expect(screen.getByTestId('workspace-tab-chat:c1')).toBeTruthy();
  act(() => {
    useChatStore.setState({ conversations: [{ id: 'c1', title: 'Trip plan', messages: [] }] as never });
    loaded = true;
    finish();
  });
  expect(useDesktopLayout.getState().tabs).toEqual([{ kind: 'chat', id: 'c1' }]);
});

it('never shows a chat in the pane beside: opening a chat beside brings it to the front and moves the work beside it', () => {
  jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
  jest.spyOn(navigationRef, 'getCurrentRoute').mockReturnValue({ name: 'ProjectDocument', key: 'd', params: { projectId: 'p', docId: 4 } } as never);
  const nav = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => undefined);
  useDesktopLayout.setState({ tabs: [doc('p/4'), { kind: 'chat', id: 'c1' }], activeTabKey: 'document:p/4' });
  openBeside({ kind: 'chat', id: 'c1' });
  expect(useDesktopLayout.getState().split).toMatchObject({ kind: 'document', id: 'p/4' });
  expect(nav).toHaveBeenLastCalledWith('Chat', { conversationId: 'c1' });
  useDesktopLayout.getState().setSplit({ kind: 'chat', id: 'c1' });
  expect(useDesktopLayout.getState().split).toBeNull();
});

it('asks before Close other tabs or Close tabs to the right drop unsaved work, and closes once you agree', () => {
  jest.spyOn(navigationRef, 'isReady').mockReturnValue(false);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  useDesktopLayout.setState({ tabs: [doc('p/1'), doc('p/2'), doc('p/3')], activeTabKey: 'document:p/1' });
  useUnsaved.getState().markUnsaved('document:p/3', 'Plan');
  closeTabsToRight('document:p/1');
  closeOtherTabs(doc('p/1'));
  expect(alert).toHaveBeenCalledTimes(2);
  expect(useDesktopLayout.getState().tabs).toHaveLength(3);
  const discard = (alert.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>).find((b) => b.text === 'Discard changes');
  act(() => discard?.onPress?.());
  expect(useDesktopLayout.getState().tabs).toEqual([doc('p/1')]);
  expect(useUnsaved.getState().sources).toEqual({});
});

it('never closes a tab with unsaved work to stay under the tab limit', () => {
  const many = Array.from({ length: MAX_TABS }, (_, i) => doc(`p/${i}`));
  useDesktopLayout.setState({ tabs: many, activeTabKey: 'document:p/5' });
  useUnsaved.getState().markUnsaved('document:p/0', 'Plan');
  useDesktopLayout.getState().openTab(doc('p/99'));
  const keys = useDesktopLayout.getState().tabs.map((t) => t.id);
  expect(keys).toContain('p/0');
  expect(keys).not.toContain('p/1');
  expect(keys).toContain('p/99');
});

it('quotes text selected inside a text box, and never reads a password box', () => {
  const field = { tagName: 'TEXTAREA', value: 'Total: Rent 1200 and more', selectionStart: 7, selectionEnd: 16 };
  (globalThis as { document?: unknown }).document = { activeElement: field };
  expect(selectedText()).toBe('Rent 1200');
  (globalThis as { document?: unknown }).document = { activeElement: { ...field, tagName: 'INPUT', type: 'password' } };
  expect(selectedText()).toBe('');
});
