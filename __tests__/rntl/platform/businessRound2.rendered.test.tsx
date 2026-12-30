/** Templates that fill and star, letters that keep, and a calendar you can add to and tick off. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TemplateLibraryTab } from '../../../src/practice/TemplateLibraryTab';
import { LettersTab } from '../../../src/letters/LettersTab';
import { AgendaTab } from '../../../src/practice/AgendaTab';
import { TeamTab } from '../../../src/practice/TeamTab';
import { usePractice } from '../../../src/practice/practiceStore';
import { useBusinessDrafts } from '../../../src/practice/draftStore';
import { completeRecords, saveRecord } from '../../../src/practice/register';
import { useKeptLetters } from '../../../src/letters/keptLetters';
import { PAPERS, STICKERS, letterSvg, DEFAULT_LAYOUT } from '../../../src/letters/letterSvg';
import { useAgentStore } from '../../../src/stores/agentStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { MarkdownText } from '../../../src/components/MarkdownText';
import RNFS from 'react-native-fs';
import * as picker from '@react-native-documents/picker';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate }) }));

it('fills what is known, stars a template and hands it to the model', () => {
  usePractice.setState({ business: 'Harbor Books' });
  render(<TemplateLibraryTab />);
  fireEvent.press(screen.getByTestId('template-price-list'));
  fireEvent.press(screen.getByTestId('template-known'));
  expect(screen.getByTestId('template-preview')).toHaveTextContent(/Harbor Books prices/);
  fireEvent.press(screen.getByTestId('template-finish'));
  expect(mockNavigate).toHaveBeenCalledWith('Chat', expect.objectContaining({ starter: expect.stringContaining('Harbor Books') }));
  fireEvent.press(screen.getByTestId('template-star'));
  fireEvent.press(screen.getByTestId('template-back'));
  expect(screen.getByText('Starred')).toBeTruthy();
});

it('keeps a letter with its stickers and draws them', () => {
  useBusinessDrafts.setState({ letter: undefined });
  render(<LettersTab />);
  fireEvent.changeText(screen.getByTestId('letter-text'), 'See you Saturday');
  fireEvent.press(screen.getByTestId('sticker-heart'));
  fireEvent.press(screen.getByTestId('letter-keep'));
  const [kept] = useKeptLetters.getState().letters;
  expect(kept).toMatchObject({ text: 'See you Saturday', stickers: ['heart'] });
  expect(screen.getByTestId(`kept-${kept.id}`)).toBeTruthy();
  expect(letterSvg({ text: 'x', paper: PAPERS[0], layout: DEFAULT_LAYOUT, stickers: ['heart'] }).xml).toContain(STICKERS.find((s) => s.id === 'heart')!.art);
});

it('adds a date in the calendar and ticks it off', () => {
  usePractice.setState({ records: [] });
  render(<AgendaTab />);
  fireEvent.changeText(screen.getByTestId('agenda-what'), 'Call the printer');
  fireEvent.press(screen.getByTestId('agenda-add'));
  expect(screen.getByText('Next 7 days')).toBeTruthy();
  const id = usePractice.getState().records![0].id;
  fireEvent.press(screen.getByTestId(`agenda-done-${id}`));
  expect(screen.queryByText('Admin: Call the printer')).toBeNull();
});

it('never cancels a vendor or drops a decision from the calendar', () => {
  usePractice.setState({ records: saveRecord(saveRecord([], { kind: 'vendor', title: 'Host', due: '2027-01-04', status: 'Active', fields: {} }), { kind: 'deliverable', title: 'Report', due: '2027-01-05', status: '', fields: {} }) });
  render(<AgendaTab />);
  const [report, host] = ['deliverable', 'vendor'].map((kind) => usePractice.getState().records!.find((r) => r.kind === kind)!);
  expect(screen.queryByTestId(`agenda-done-${host.id}`)).toBeNull();
  expect(screen.getByTestId(`agenda-done-${report.id}`)).toHaveTextContent('Sent');
  expect(completeRecords(usePractice.getState().records!, new Set([host.id])).find((r) => r.id === host.id)!.status).toBe('Active');
});

it('shows how far a chat with a role has got', () => {
  const agent = useAgentStore.getState().createAgent({ name: 'Business CFO', description: '', systemPrompt: 'x' });
  const id = useChatStore.getState().createConversation('m', 'CFO chat');
  useChatStore.getState().setConversationAgent(id, agent.id);
  useChatStore.getState().addMessage(id, { role: 'user', content: 'Cash?' });
  render(<TeamTab />);
  expect(screen.getByText('Continue (1)')).toBeTruthy();
  expect(screen.getAllByText('Chat').length).toBeGreaterThan(5);
});

it('saves a table in an answer as a CSV file', async () => {
  // The device boundary: writing the file and the phone's "save to" picker.
  const wrote = jest.spyOn(RNFS, 'writeFile');
  jest.spyOn(picker, 'saveDocuments').mockResolvedValue([{ uri: 'file://saved', name: 'table.csv', error: null }] as never);
  render(<MarkdownText>{'| Item | Cost |\n|---|---|\n| Ink, black | 12 |'}</MarkdownText>);
  fireEvent.press(screen.getByTestId('copy-table-more'));
  fireEvent.press(screen.getByTestId('copy-table-save-as-csv'));
  expect(await screen.findByText('Saved')).toBeTruthy();
  expect(wrote).toHaveBeenCalledWith(expect.stringContaining('table.csv'), expect.stringContaining('"Ink, black",12'), 'utf8');
});
