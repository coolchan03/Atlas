/** Timing work, payment terms, following up with clients, moving deadlines and the bookkeeper's spreadsheets. */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { saveDocuments } from '@react-native-documents/picker';
import RNFS from 'react-native-fs';
import { PracticeScreen } from '../../../src/practice/PracticeScreen';
import { usePractice } from '../../../src/practice/practiceStore';
import { useBusinessDrafts } from '../../../src/practice/draftStore';
import { addDeadline, dayText, invoiceText, logTime, newClient, recordInvoice, DAY, type Client } from '../../../src/practice/clients';
import { mergePractice } from '../../../src/services/nearbySync/businessMerge';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: () => () => {} }),
  useIsFocused: () => true,
  useRoute: () => ({ params: {} }),
}));

const NOON = new Date(2026, 5, 15, 12, 0).getTime();
const hourly = (name: string, more: Partial<Client> = {}): Client => ({ ...newClient(name, { stage: 'active', billing: 'hourly', feeCents: 6000 }, NOON - 90 * DAY), ...more });
const saved = (id: string) => usePractice.getState().clients.find((c) => c.id === id)!;
let clock = NOON;

beforeEach(() => {
  clock = NOON;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  usePractice.setState({ clients: [], records: [] });
  useBusinessDrafts.setState({ drafts: {}, hidden: {}, timer: undefined });
});
afterEach(() => jest.restoreAllMocks());

const open = (tab: string) => fireEvent.press(screen.getByTestId(`practice-tab-${tab}`));

it('times work onto a client, and puts the chosen payment terms on the next invoice', () => {
  const ada = hourly('Ada Books');
  usePractice.setState({ clients: [ada, hourly('Bo Bakery')] });
  render(<PracticeScreen />);
  fireEvent.press(screen.getByTestId(`practice-open-${ada.id}`));
  fireEvent.press(screen.getByTestId('client-timer-start'));
  clock += 25 * 60_000;
  open('today');
  expect(screen.getByTestId('today-timer')).toHaveTextContent(/Timing Ada Books: 25 min/);
  fireEvent.press(screen.getByTestId('today-timer-stop'));
  expect(screen.getByTestId('today-timer-said')).toHaveTextContent('Logged 25 min for Ada Books.');
  expect(saved(ada.id).hours.map((h) => h.minutes)).toEqual([25]);
  expect(screen.getByTestId(`today-month-${ada.id}`)).toHaveTextContent('Ada Books: 25 min');
  open('clients');
  expect(screen.getByTestId(`practice-money-${ada.id}`)).toHaveTextContent('25 min to invoice.');
  fireEvent.press(screen.getByTestId(`practice-open-${ada.id}`));
  fireEvent.press(screen.getByTestId('client-terms-14'));
  fireEvent.press(screen.getByTestId('client-quick-30'));
  fireEvent.press(screen.getByTestId('client-log-time'));
  const now = saved(ada.id);
  expect(now.hours.map((h) => h.minutes)).toEqual([25, 30]);
  expect(invoiceText(now, { from: 'Me', ref: 'A1', now: NOON })).toContain(`Due: ${dayText(NOON + 14 * DAY)}`);
  expect(recordInvoice(now, { ref: 'A1', cents: 5500, entryIds: [], now: NOON }).invoices![0].dueDay).toBe(new Date(2026, 5, 29).getTime());
});

it('says how old unpaid money is, and who has gone quiet', () => {
  const late = recordInvoice(logTime(hourly('Ada Books', { termsDays: 14 }), { minutes: 60, note: '', day: NOON - 70 * DAY }), { ref: 'OLD', cents: 6000, entryIds: [], now: NOON - 70 * DAY });
  const other = recordInvoice(hourly('Bo Bakery'), { ref: 'NEW', cents: 2500, entryIds: [], now: NOON - 3 * DAY });
  usePractice.setState({ clients: [late, other] });
  render(<PracticeScreen />);
  open('today');
  expect(screen.getByTestId('today-money')).toHaveTextContent(/25\.00 up to 30 days, 0\.00 31 to 60 days, 60\.00 over 60 days/);
  expect(screen.getByTestId('today-money')).toHaveTextContent(/Most invoiced: Ada Books 60\.00, Bo Bakery 25\.00/);
  expect(screen.getByTestId(`today-quiet-${late.id}`)).toHaveTextContent('Ada Books: 90 days');
  fireEvent.press(screen.getByTestId(`today-contacted-${late.id}`));
  expect(screen.queryByTestId(`today-quiet-${late.id}`)).toBeNull();
  open('clients');
  fireEvent.press(screen.getByTestId(`practice-open-${late.id}`));
  expect(screen.getByTestId('client-invoice-OLD')).toHaveTextContent(/56 days overdue/);
  expect(screen.getByTestId('client-last-contact')).toHaveTextContent('Contacted today');
  fireEvent.changeText(screen.getByTestId('client-dated-note'), 'Called about Q2');
  fireEvent.press(screen.getByTestId('client-dated-add'));
  expect(saved(late.id).notes).toBe(`${dayText(NOON)}: Called about Q2`);
  // A contact noted on another device is kept even when this copy of the client is newer.
  const merged = mergePractice({ clients: [{ ...hourly('C'), id: 'x', contactedAt: undefined }] }, { clients: [{ ...hourly('C'), id: 'x', contactedAt: NOON }] });
  expect(merged.clients[0].contactedAt).toBe(NOON);
});

it('moves and finishes deadlines from the Deadlines tab, with undo', () => {
  const ada = addDeadline(addDeadline(hourly('Ada Books'), 'Send statements', NOON + 2 * DAY), 'Payroll', { due: NOON + 3 * DAY, repeat: 'monthly' });
  usePractice.setState({ clients: [ada] });
  const [once, monthly] = ada.deadlines;
  render(<PracticeScreen />);
  open('deadlines');
  expect(screen.queryByTestId(`deadlines-later-${monthly.id}`)).toBeNull();
  fireEvent.press(screen.getByTestId(`deadlines-later-${once.id}`));
  expect(screen.getByTestId(`practice-due-${once.id}`)).toHaveTextContent(new RegExp(dayText(NOON + 9 * DAY)));
  fireEvent.press(screen.getByTestId('deadlines-undo'));
  expect(screen.getByTestId(`practice-due-${once.id}`)).toHaveTextContent(new RegExp(dayText(NOON + 2 * DAY)));
  fireEvent.press(screen.getByTestId(`deadlines-done-${once.id}`));
  expect(screen.queryByTestId(`practice-due-${once.id}`)).toBeNull();
  fireEvent.press(screen.getByTestId('deadlines-undo'));
  expect(screen.getByTestId(`practice-due-${once.id}`)).toBeTruthy();
  fireEvent.press(screen.getByTestId('deadlines-window-7'));
  fireEvent.press(screen.getByTestId(`deadlines-done-${monthly.id}`));
  expect(screen.getByTestId('deadlines-said')).toHaveTextContent('Payroll is done. Its next date is listed.');
});

it('saves a timesheet a spreadsheet can open', async () => {
  usePractice.setState({ clients: [logTime(hourly('=Ada'), { minutes: 90, note: 'Books, May' })] });
  render(<PracticeScreen />);
  open('today');
  const write = jest.spyOn(RNFS, 'writeFile');
  (saveDocuments as jest.Mock).mockResolvedValueOnce([{ uri: 'file:///x', name: 'timesheet.csv', error: null }]);
  await act(async () => { fireEvent.press(screen.getByTestId('today-timesheet')); });
  await waitFor(() => expect(screen.getByTestId('today-files-said')).toHaveTextContent(/^Saved 1 rows to /));
  expect(write.mock.calls[0][1]).toContain(`${dayText(NOON)},'=Ada,90,"Books, May",no,90.00`);
});
