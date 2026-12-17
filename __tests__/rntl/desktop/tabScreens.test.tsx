/**
 * On Windows each document, artifact and tool tab keeps a screen of its own: switching tabs brings that screen back as it was,
 * closing a tab takes its screen off the stack, and closing a tab with unsaved work still asks first.
 */
import React, { useState } from 'react';
import { Alert, Dimensions, Platform, Pressable, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { WideNavLayout } from '../../../src/navigation/WideNavLayout';
import { navigationRef } from '../../../src/utils/navigationRef';
import { useDesktopLayout } from '../../../src/windowsHost/desktopLayout';
import { useShellPrefs } from '../../../src/design/shellPrefs';
import { useUnsaved } from '../../../src/shell/unsavedChanges';
import { closeTab, showTab } from '../../../src/windowsHost/workspaceActions';
import { tabScreenId } from '../../../src/windowsHost/tabScreens';
import type { WorkspaceTab } from '../../../src/windowsHost/workspaceTabs';

const Stack = createNativeStackNavigator();
let mounts = 0;

/** Stands in for the document editor: its typed text lives only in the screen, as a real editor's cursor and scroll do. */
function DocProbe({ route }: { route: { params: { docId: number } } }) {
  const [typed, setTyped] = useState('');
  React.useEffect(() => { mounts += 1; }, []);
  return (
    <Pressable testID={`doc-${route.params.docId}`} onPress={() => setTyped((t) => `${t}x`)}>
      <Text testID={`typed-${route.params.docId}`}>{typed}</Text>
    </Pressable>
  );
}
const Home = () => <Text>home</Text>;
const doc = (docId: number): WorkspaceTab => ({ kind: 'document', id: `p/${docId}`, params: { projectId: 'p', docId } });

const app = (
  <NavigationContainer ref={navigationRef}>
    <WideNavLayout enabled>
      <Stack.Navigator screenOptions={{ headerShown: false, animation: 'none' }}>
        <Stack.Screen name="Home" component={Home} />
        <Stack.Screen name="ProjectDocument" component={DocProbe as never} getId={tabScreenId('ProjectDocument')} />
      </Stack.Navigator>
    </WideNavLayout>
  </NavigationContainer>
);
const docRoutes = () => (navigationRef.getRootState()?.routes ?? []).filter((r) => r.name === 'ProjectDocument').length;

beforeEach(() => {
  mounts = 0;
  Platform.OS = 'web';
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 1600, height: 900, scale: 1, fontScale: 1 });
  useShellPrefs.setState({ sidebarCollapsed: false, inspectorOpen: false });
  useDesktopLayout.setState({ tabs: [], activeTabKey: null, split: null, closedTabs: [] });
  useUnsaved.setState({ sources: {} });
});
afterEach(() => {
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  jest.restoreAllMocks();
});

it('keeps each document tab on its own screen, so switching back finds it as it was', () => {
  const screen = render(app);
  act(() => showTab(doc(1)));
  fireEvent.press(screen.getByTestId('doc-1'));
  fireEvent.press(screen.getByTestId('doc-1'));
  act(() => showTab(doc(2)));
  fireEvent.press(screen.getByTestId('doc-2'));
  act(() => showTab(doc(1)));
  expect(screen.getByTestId('typed-1')).toHaveTextContent('xx');
  expect(screen.getByTestId('typed-2', { includeHiddenElements: true })).toHaveTextContent('x');
  expect(mounts).toBe(2);
  expect(docRoutes()).toBe(2);
});

it('takes a closed tab off the stack, and asks first when it has unsaved work', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const screen = render(app);
  act(() => showTab(doc(1)));
  act(() => showTab(doc(2)));
  useUnsaved.getState().markUnsaved('document:p/1', 'Plan');
  act(() => closeTab('document:p/1'));
  expect(alert).toHaveBeenCalled();
  expect(docRoutes()).toBe(2);
  const discard = (alert.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>).find((b) => b.text === 'Discard changes');
  act(() => discard?.onPress?.());
  expect(useDesktopLayout.getState().tabs.map((t) => t.id)).toEqual(['p/2']);
  expect(docRoutes()).toBe(1);
  expect(screen.queryByTestId('doc-1')).toBeNull();
  expect(screen.getByTestId('typed-2')).toBeTruthy();
});

it('keeps one screen off Windows, as phones and tablets always had', () => {
  Platform.OS = 'android';
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  expect(tabScreenId('ProjectDocument')({ params: { projectId: 'p', docId: 1 } })).toBeUndefined();
  Platform.OS = 'web';
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  expect(tabScreenId('ProjectDocument')({ params: { projectId: 'p', docId: 1 } })).toBe('document:p/1');
  expect(tabScreenId('Chat')({ params: { conversationId: 'c' } })).toBeUndefined();
});
