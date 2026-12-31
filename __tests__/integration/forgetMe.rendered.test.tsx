/** "Forget everything about me" wipes what Atlas keeps about the person, after a confirm that says what goes, and leaves chats alone. */
import { requireRTL } from '../harness/nativeBoundary';

it('says what will go, wipes it on yes, and keeps it on cancel', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { useAboutMe } = require('../../src/stores/aboutMeStore');
  const { useAgentStore } = require('../../src/stores/agentStore');
  const { useAppStore } = require('../../src/stores/appStore');
  const { useTherapyStore } = require('../../src/stores/therapyStore');
  const { useAutofillProfile } = require('../../src/services/browser/autofillProfile');
  const { useChatStore } = require('../../src/stores/chatStore');
  const { AboutYouScreen } = require('../../src/screens/AboutYouScreen');

  useAboutMe.getState().setField('name', 'Jordan');
  useAboutMe.getState().addMemory('Works as an accountant');
  useAboutMe.getState().addMemory('Lives near the lake');
  const helper = useAgentStore.getState().agents[0];
  useAgentStore.getState().updateAgent(helper.id, { memories: ['Prefers short answers'] });
  useAppStore.getState().updateSettings({ aiStyle: { custom: 'Use metric units.' } });
  useTherapyStore.getState().addIssue('sleep', 'late nights');
  useAutofillProfile.getState().setField('email', 'a@example.com');
  const chatsBefore = useChatStore.getState().conversations.length;

  const alert = jest.spyOn(Alert, 'alert');
  const nav = { navigate: jest.fn(), goBack: jest.fn() };
  jest.spyOn(require('@react-navigation/native'), 'useNavigation').mockReturnValue(nav);
  const r = rtl.render(React.createElement(AboutYouScreen));

  rtl.fireEvent.press(r.getByTestId('forget-everything'));
  const [title, message, buttons] = alert.mock.calls[0] as [string, string, Array<{ text: string; onPress?: () => void }>];
  expect(title).toBe('Forget everything about you?');
  expect(message).toContain('2 saved facts');
  expect(message).toContain('1 fact your helpers remember');
  expect(message).toContain('your standing instructions');
  expect(message).toContain('Your chats, documents, journal and files stay.');

  buttons.find((b) => b.text === 'Cancel')?.onPress?.();
  expect(useAboutMe.getState().memories).toHaveLength(2);

  rtl.act(() => { buttons.find((b) => b.text === 'Forget everything')!.onPress!(); });
  expect(useAboutMe.getState().memories).toEqual([]);
  expect(useAboutMe.getState().about.name).toBe('');
  expect(useAgentStore.getState().agents.every((a: any) => !a.memories?.length)).toBe(true);
  expect(useAppStore.getState().settings.aiStyle?.custom).toBe('');
  expect(useTherapyStore.getState().issues).toEqual([]);
  expect(useAutofillProfile.getState().profile.email).toBe('');
  expect(useChatStore.getState().conversations.length).toBe(chatsBefore);
  expect(r.getByTestId('forget-everything-done')).toBeTruthy();
});
