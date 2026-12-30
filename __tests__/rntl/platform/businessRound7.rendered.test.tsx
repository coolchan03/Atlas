/** Undo and bulk actions that only touch what you chose, records pasted from a spreadsheet, status updates, and new commands. */
import React from 'react';
import { Clipboard } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { RecordsTab } from '../../../src/practice/RecordsTab';
import { TodayTab } from '../../../src/practice/TodayTab';
import { PracticeScreen } from '../../../src/practice/PracticeScreen';
import { ChatInput } from '../../../src/components/ChatInput';
import { usePractice } from '../../../src/practice/practiceStore';
import { useBusinessDrafts } from '../../../src/practice/draftStore';
import { newClient, addDeadline } from '../../../src/practice/clients';
import { recordsCsv, saveRecord, type BusinessRecord } from '../../../src/practice/register';
import { importRecords } from '../../../src/practice/recordsImport';
import { runChatCommand } from '../../../src/chats/chatCommands';
import { useChatStore } from '../../../src/stores/chatStore';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: () => () => {} }),
  useIsFocused: () => true,
  useRoute: () => ({ params: {} }),
}));

const titles = () => usePractice.getState().records!.map((r) => r.title).sort();
const make = (title: string, due = '') => saveRecord([], { kind: 'deliverable', title, status: 'Not started', due, fields: {} })[0];
const idOf = (title: string) => usePractice.getState().records!.find((r) => r.title === title)!.id;

beforeEach(() => { usePractice.setState({ records: [], clients: [] }); useBusinessDrafts.setState({ drafts: {}, hidden: {} }); });

it('leaves hidden selections alone, and undo keeps what was added since', () => {
  usePractice.setState({ records: [make('Apple return'), make('Berry ledger')] });
  render(<RecordsTab />);
  fireEvent.press(screen.getByTestId(`record-select-${idOf('Apple return')}`));
  fireEvent.press(screen.getByTestId(`record-select-${idOf('Berry ledger')}`));
  fireEvent.changeText(screen.getByTestId('record-search'), 'apple');
  fireEvent.press(screen.getByTestId('record-bulk-delete'));
  expect(titles()).toEqual(['Berry ledger']);
  fireEvent.changeText(screen.getByTestId('record-field-title'), 'Cherry audit');
  fireEvent.press(screen.getByTestId('record-save'));
  fireEvent.press(screen.getByTestId('record-undo'));
  expect(titles()).toEqual(['Apple return', 'Berry ledger', 'Cherry audit']);
});

it('adds expenses pasted from a spreadsheet once, and reads back its own export', () => {
  render(<RecordsTab />);
  fireEvent.press(screen.getByTestId('record-kind-expense'));
  fireEvent.press(screen.getByTestId('record-import-open'));
  const paste = 'Paper, 2026-01-05, 12.50, supplies\nTaxi, 2026-01-06, 30, travel\nPaper, 2026-01-05, 12.50, supplies\nBad, 2026-13-40, 1';
  fireEvent.changeText(screen.getByTestId('record-import-text'), paste);
  fireEvent.press(screen.getByTestId('record-import-add'));
  expect(screen.getByTestId('record-note')).toHaveTextContent('Added 2. 1 already listed. Left out, Bad: Use a real date in YYYY-MM-DD form.');
  expect(screen.getByTestId('record-totals')).toHaveTextContent('Total 42.50: travel 30.00, supplies 12.50');
  const saved = usePractice.getState().records!;
  expect(importRecords([], 'expense', 'What was bought\tDate\tAmount\nInk\t2026-02-01\t9').records.map((r) => [r.title, r.due, r.fields.amount])).toEqual([['Ink', '2026-02-01', '9']]);
  expect(importRecords([], 'expense', recordsCsv('expense', saved)).added).toBe(2);
  expect(importRecords(saved, 'expense', recordsCsv('expense', saved))).toMatchObject({ added: 0, skipped: 2 });
  fireEvent.press(screen.getByTestId('record-undo'));
  expect(usePractice.getState().records).toEqual([]);
});

it('finishes or moves due work from Today, with undo', () => {
  usePractice.setState({ records: [make('Send books', '2020-01-10'), make('File report', '2020-01-11')] });
  render(<TodayTab onOpen={jest.fn()} />);
  const due = (title: string) => usePractice.getState().records!.find((r: BusinessRecord) => r.title === title)!;
  fireEvent.press(screen.getByTestId(`today-later-${idOf('Send books')}`));
  expect(due('Send books').due > new Date().toISOString().slice(0, 10)).toBe(true);
  fireEvent.press(screen.getByTestId(`today-done-${idOf('File report')}`));
  expect(due('File report').status).toBe('Sent');
  fireEvent.press(screen.getByTestId('today-undo'));
  expect(due('File report').status).toBe('Not started');
});

it('copies a status update without internal notes', () => {
  const copied = jest.spyOn(Clipboard, 'setString');
  const client = addDeadline(newClient('Ana Ruiz'), 'Quarterly filing', new Date(2030, 0, 15).getTime());
  usePractice.setState({
    clients: [client],
    records: saveRecord([], { kind: 'deliverable', title: 'March books', status: 'In progress', due: '2030-01-05', fields: { client: 'ana ruiz', clientNote: 'Waiting on one statement', internalNote: 'Fee is late', reviewer: 'Sam' } }),
  });
  render(<PracticeScreen />);
  fireEvent.press(screen.getByTestId('practice-tab-clients'));
  fireEvent.press(screen.getByText('Ana Ruiz'));
  fireEvent.press(screen.getByTestId('client-status-update'));
  const text = String(copied.mock.calls[copied.mock.calls.length - 1][0]);
  expect(text).toContain('- March books (in progress, due 2030-01-05): Waiting on one statement');
  expect(text).toContain('- Quarterly filing: 2030-01-15');
  expect(text).not.toMatch(/Fee is late|Sam/);
});

it('takes instructions, counts chats and sends the new commands', () => {
  useChatStore.setState({ conversations: [] });
  const chats = useChatStore.getState();
  const id = chats.createConversation('m', 'Menu');
  chats.addMessage(id, { role: 'user', content: 'Write a menu' });
  chats.addMessage(id, { role: 'assistant', content: 'Soup and bread', generationMeta: { gpu: false, modelName: 'Test model', tokensPerSecond: 20 } });
  const onSend = jest.fn();
  render(<ChatInput onSend={onSend} conversationId={id} />);
  const run = (text: string) => { fireEvent.changeText(screen.getByTestId('chat-input'), text); act(() => { fireEvent.press(screen.getByTestId('send-button')); }); };
  const note = () => screen.getByTestId('command-note').props.children as string;
  run('/instruct Always answer in Spanish');
  expect(useChatStore.getState().conversations[0].instructions).toBe('Always answer in Spanish');
  run('/instruct off');
  expect(useChatStore.getState().conversations[0].instructions).toBe('');
  run('/stats');
  expect(note()).toContain('1 chat, 2 messages');
  expect(note()).toContain('Most answers came from Test model (1).');
  expect(note()).toContain('20.0 tokens a second');
  expect(onSend).not.toHaveBeenCalled();
  for (const name of ['continue', 'review', 'tests', 'commit', 'checklist', 'table']) expect(runChatCommand(`/${name}`, id)).toHaveProperty('send');
  for (const name of ['fix', 'translate', 'proofread', 'proscons']) expect(runChatCommand(`/${name}`, id)).toHaveProperty('note');
  expect(runChatCommand('/translate French', id)).toEqual({ send: 'Translate your last answer into the language named here, keeping the meaning and layout: French' });
});
