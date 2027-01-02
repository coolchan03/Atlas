/** A model can open any screen of the app by name, and read what was saved on one, but only what the person agreed to. */
import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { executeToolCall } from '../../src/services/tools/handlers';
import { classifyTool, needsApproval } from '../../src/services/tools/toolPolicy';
import { JournalScreen } from '../../src/journal/JournalScreen';
import { useJournal } from '../../src/journal/store';
import { navigationRef } from '../../src/utils/navigationRef';
import '../../src/connect/screenRecords';

const Stack = createNativeStackNavigator();
const Start = () => <Text>start</Text>;
const call = async (name: string, args: Record<string, unknown>) => { const r = await executeToolCall({ id: name, name, arguments: args }); if (r.error) throw new Error(r.error); return r; };

it('opens a screen by its name, and says which are close when the name is not one', async () => {
  const app = render(
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Start" component={Start} />
        <Stack.Screen name="Journal" component={JournalScreen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  expect(app.queryByTestId('journal-text')).toBeNull();
  await act(async () => { expect((await call('open_screen', { name: 'journal' })).content).toBe('Opened Journal.'); });
  expect(app.getByTestId('journal-text')).toBeTruthy();

  expect((await call('open_screen', { name: 'offline' })).content).toMatch(/closest are: .*Offline library/);
  expect((await call('open_screen', { name: 'qqqzzz' })).content).toMatch(/No screen in this version/);
  // Opening changes nothing, so it does not stop to ask.
  expect(needsApproval(classifyTool('open_screen'))).toBe(false);
});

it('reads what was saved on a screen, after asking', async () => {
  useJournal.getState().save('2026-03-02', 'Met the new bakery client about their books.', null);
  const read = await call('read_screen_records', { screen: 'Journal' });
  expect(read.content).toMatch(/Saved on Journal:[\s\S]*bakery client/);
  expect(needsApproval(classifyTool('read_screen_records'))).toBe(true);
  expect((await call('read_screen_records', { screen: 'Compass rose' })).content).toMatch(/keeps no saved records|These screens do|Nothing is saved/);
  expect((await call('read_screen_records', { screen: 'Calculator' })).content).toMatch(/keeps no saved records\. These screens do: .*Journal/);
});

it('reads drafts saved in Approvals for the person to review', async () => {
  const { useApprovalQueue } = require('../../src/services/approvals/approvalQueue');
  useApprovalQueue.setState({ items: [] });
  useApprovalQueue.getState().add('Reply to Sam', 'Thursday works for me.');
  await new Promise((resolve) => setTimeout(resolve, 0));
  const read = await call('read_screen_records', { screen: 'Approvals' });
  expect(read.content).toMatch(/Saved on Approvals:[\s\S]*Reply to Sam[\s\S]*Thursday works/);
});
