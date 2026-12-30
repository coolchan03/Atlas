/** Looking things up in a chat, keeping something from it, your own slash commands, and Tab to finish one. */
import React from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { ChatInput } from '../../../src/components/ChatInput';
import { CHAT_COMMANDS, runChatCommand } from '../../../src/chats/chatCommands';
import { calledSlashTool } from '../../../src/services/tools/slashCommands';
import { composerKeyHandler } from '../../../src/components/ChatInput/composerKeys';
import { useChatStore } from '../../../src/stores/chatStore';
import { useAboutMe } from '../../../src/stores/aboutMeStore';
import { usePromptLibrary } from '../../../src/prompts/store';
import { HeardReview } from '../../../src/atlasVoice/HeardReview';
import { useVoiceReview } from '../../../src/components/ChatInput/useVoiceReview';
import { useAtlasVoiceStore } from '../../../src/atlasVoice/store';

function seed() {
  const chats = useChatStore.getState();
  const id = chats.createConversation('m', 'Launch plan');
  chats.addMessage(id, { role: 'user', content: 'Plan the bakery launch' });
  chats.addMessage(id, { role: 'assistant', content: 'See https://example.com/guide (and https://en.wikipedia.org/wiki/Bread_(food)).\n- [ ] Order flour\n- [ ] Print flyers\n' });
  chats.addMessage(id, { role: 'assistant', content: '- [x] Print flyers' });
  return id;
}
const note = () => screen.getByTestId('command-note').props.children as string;
const type = (text: string) => fireEvent.changeText(screen.getByTestId('chat-input'), text);
const send = () => fireEvent.press(screen.getByTestId('send-button'));

function open(conversationId: string) {
  const onSend = jest.fn();
  render(<ChatInput onSend={onSend} conversationId={conversationId} />);
  return onSend;
}

it('finds words, links and unticked tasks without sending anything', () => {
  const onSend = open(seed());
  type('/find bakery'); send();
  expect(note()).toContain('1 message with "bakery"');
  type('/links'); send();
  expect(note()).toBe('2 links:\nhttps://example.com/guide\nhttps://en.wikipedia.org/wiki/Bread_(food)');
  type('/tasks'); send();
  expect(note()).toBe('1 open task:\n☐ Order flour');
  fireEvent.press(screen.getByTestId('command-note-close'));
  expect(screen.queryByTestId('command-note')).toBeNull();
  expect(onSend).not.toHaveBeenCalled();
});

it('saves a message as your own command and puts your words into it', () => {
  usePromptLibrary.setState({ prompts: [] });
  const onSend = open(seed());
  type('/saveprompt Launch Plan'); send();
  expect(note()).toContain('Type /launch-plan');
  type('/saveprompt find'); send();
  expect(note()).toContain('built-in command');
  type('/saveprompt remember'); send();
  expect(note()).toContain('already runs a tool or skill');
  type('/laun');
  fireEvent.press(screen.getByTestId('command-suggestion-launch-plan'));
  type('/launch-plan for Friday'); send();
  expect(screen.getByTestId('chat-input').props.value).toBe('Plan the bakery launch\n\nfor Friday');
  usePromptLibrary.getState().save({ title: 'Greet', text: 'Write hello to $ARGUMENTS.' });
  expect(runChatCommand('/greet Ana', null)).toEqual({ draft: 'Write hello to Ana.' });
  expect(onSend).not.toHaveBeenCalled();
});

it('lists saved facts, sets the tone, says what goes along, and keeps nothing from a private chat', async () => {
  useAboutMe.setState({ memories: ['I bill on Fridays'] });
  usePromptLibrary.setState({ prompts: [] });
  const id = seed();
  open(id);
  type('/memory'); send();
  expect(note()).toContain('I bill on Fridays');
  type('/tone precise'); send();
  expect(note()).toBe('Tone set to Precise.');
  type('/context'); send();
  await waitFor(() => expect(note()).toContain('Tone: Precise'));
  expect(note()).toContain('Saved facts about you: 1');
  useChatStore.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === id ? { ...c, isPrivate: true } : c)) }));
  expect(runChatCommand('/saveprompt Secret', id)).toEqual({ note: 'This chat is private or locked, so nothing from it is saved.' });
  expect(usePromptLibrary.getState().prompts).toEqual([]);
});

it('gives no command a name that a tool would take first', () => {
  expect(CHAT_COMMANDS.filter((c) => calledSlashTool(`/${c.name} x`)).map((c) => c.name)).toEqual([]);
});

it('finishes a command with Tab on a keyboard, and leaves Tab alone otherwise', () => {
  const sendIt = jest.fn();
  const stop = jest.fn();
  (globalThis as { document?: unknown }).document = {};
  composerKeyHandler(sendIt, undefined, () => true)({ nativeEvent: { key: 'Tab' }, preventDefault: stop });
  composerKeyHandler(sendIt, undefined, () => false)({ nativeEvent: { key: 'Tab' }, preventDefault: stop });
  delete (globalThis as { document?: unknown }).document;
  expect(stop).toHaveBeenCalledTimes(1);
  expect(sendIt).not.toHaveBeenCalled();
});

it('lets the words a call heard be fixed before they are sent', () => {
  const sendIt = jest.fn();
  const drop = jest.fn();
  render(<HeardReview text="book the for pm slot" onSend={sendIt} onDiscard={drop} />);
  fireEvent.changeText(screen.getByTestId('voice-heard-text'), 'book the 4 pm slot');
  fireEvent.press(screen.getByTestId('voice-heard-send'));
  expect(sendIt).toHaveBeenCalledWith('book the 4 pm slot');
  fireEvent.press(screen.getByTestId('voice-heard-discard'));
  expect(drop).toHaveBeenCalled();
});

it('sends the recording with the heard words only when they were not corrected', () => {
  useAtlasVoiceStore.setState({ reviewFirst: true });
  const sent = jest.fn();
  const clip = { id: 'a', type: 'audio' as const, uri: 'file:///a.wav' };
  const hook = renderHook(() => useVoiceReview('c', true));
  act(() => hook.result.current.hold!('call Ana', clip));
  expect(hook.result.current.callProps(false, sent).disabled).toBe(true);
  act(() => hook.result.current.callProps(false, sent).onSendHeard('call Anna'));
  act(() => hook.result.current.hold!('call Ana', clip));
  act(() => hook.result.current.callProps(false, sent).onSendHeard('call Ana'));
  expect(sent.mock.calls).toEqual([['call Anna', undefined], ['call Ana', clip]]);
  useAtlasVoiceStore.setState({ reviewFirst: false });
});
