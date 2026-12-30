/** Client list search, bulk add and export; contact links; records by month; the year's money; and two more calculators. */
import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import { PracticeScreen } from '../../../src/practice/PracticeScreen';
import { RecordsTab } from '../../../src/practice/RecordsTab';
import { TodayTab } from '../../../src/practice/TodayTab';
import { CalculatorsSection } from '../../../src/practice/CalculatorsSection';
import { usePractice } from '../../../src/practice/practiceStore';
import { newClient, recordInvoice } from '../../../src/practice/clients';
import { contactParts, filterClients, SHOW_ALL } from '../../../src/practice/clientList';
import { inPeriod, saveRecord } from '../../../src/practice/register';
import { csvEscapeCell } from '../../../src/business/socialCalendarCsv';
import { LeadQueueTab } from '../../../src/practice/LeadQueueTab';
import { useLeads } from '../../../src/leads/leadStore';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: () => () => {} }),
  useIsFocused: () => true,
  useRoute: () => ({ params: {} }),
}));

const written = () => jest.spyOn(RNFS, 'writeFile');
const lastText = (wrote: ReturnType<typeof written>) => String(wrote.mock.calls[wrote.mock.calls.length - 1][1]);

it('adds many clients from a list, finds them, and saves the list', async () => {
  usePractice.setState({ clients: [], records: [] });
  const wrote = written();
  render(<PracticeScreen />);
  fireEvent.press(screen.getByTestId('practice-tab-clients'));
  fireEvent.press(screen.getByTestId('clients-paste-open'));
  fireEvent.changeText(screen.getByTestId('clients-paste-text'), 'name,contact,services\nAna Ruiz,ana@example.com,bookkeeping; taxes\nBen Ode,555 010 2000\nana ruiz,x@example.com');
  expect(screen.getByTestId('clients-paste-preview')).toHaveTextContent('2 to add, 1 already listed. First: Ana Ruiz');
  fireEvent.press(screen.getByTestId('clients-paste-add'));
  expect(usePractice.getState().clients.map((c) => c.name)).toEqual(['Ana Ruiz', 'Ben Ode']);
  expect(usePractice.getState().clients[0].services).toEqual(['bookkeeping', 'taxes']);
  fireEvent.changeText(screen.getByTestId('clients-search'), 'taxes');
  expect(screen.getByText('Ana Ruiz')).toBeTruthy();
  expect(screen.queryByText('Ben Ode')).toBeNull();
  fireEvent.press(screen.getByTestId('clients-stage-active'));
  expect(screen.getByText('No client matches. Choose All or clear the search.')).toBeTruthy();
  fireEvent.press(screen.getByTestId('clients-export'));
  await waitFor(() => expect(screen.getByTestId('clients-note')).toHaveTextContent(/^Saved 2 to /));
  expect(lastText(wrote)).toContain('Ana Ruiz,ana@example.com,Lead,bookkeeping; taxes');
});

it('opens the mail or phone app for a client, and keeps spreadsheet cells as text', () => {
  const opened = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  usePractice.setState({ clients: [newClient('Ana Ruiz', { contact: 'ana@example.com, +1 555 010 2000' })] });
  render(<PracticeScreen />);
  fireEvent.press(screen.getByTestId('practice-tab-clients'));
  fireEvent.press(screen.getByText('Ana Ruiz'));
  fireEvent.press(screen.getByTestId('client-email'));
  fireEvent.press(screen.getByTestId('client-call'));
  expect(opened.mock.calls.map((c) => c[0])).toEqual(['mailto:ana@example.com?subject=&body=Hi%20Ana%20Ruiz%2C%0A%0A', 'tel:+15550102000']);
  expect(contactParts('https://example.com/post/123456789')).toEqual({ email: undefined, phone: undefined });
  expect(csvEscapeCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  expect(filterClients([newClient('Zed'), newClient('Amy')], { ...SHOW_ALL, sort: 'name' }).map((c) => c.name)).toEqual(['Amy', 'Zed']);
});

it('marks what is overdue, totals a month of expenses and saves it', async () => {
  const today = new Date().toISOString().slice(0, 10);
  let records = saveRecord([], { kind: 'expense', title: 'Old printer', status: 'No receipt', due: '2020-01-15', fields: { amount: '90' } });
  records = saveRecord(records, { kind: 'expense', title: 'Paper', status: 'No receipt', due: today, fields: { amount: '12.50', category: 'supplies' } });
  usePractice.setState({ records });
  const wrote = written();
  render(<RecordsTab />);
  fireEvent.press(screen.getByTestId('record-kind-expense'));
  expect(screen.getByText(/^Overdue, No receipt, 2020-01-15/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('record-period-month'));
  expect(screen.getByTestId('record-totals')).toHaveTextContent('Total 12.50: supplies 12.50');
  fireEvent.press(screen.getByTestId('record-csv-file'));
  await waitFor(() => expect(screen.getByTestId('record-note')).toHaveTextContent(/^Saved to /));
  expect(lastText(wrote)).toContain('Paper');
  expect(lastText(wrote)).not.toContain('Old printer');
  expect(inPeriod(records, 'last', '2020-02-10').map((r) => r.title)).toEqual(['Old printer']);
});

it('shows the year in money and drafts a reminder email', () => {
  const opened = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const client = recordInvoice(newClient('Ana Ruiz', { contact: 'ana@example.com' }), { ref: 'INV-1', cents: 25000, entryIds: [] });
  usePractice.setState({ clients: [client], records: [] });
  render(<TodayTab onOpen={jest.fn()} />);
  expect(screen.getByTestId('today-money')).toHaveTextContent(/Invoiced: 250\.00\. Paid of that: 0\.00\. Still open: 250\.00\./);
  fireEvent.press(screen.getByTestId('today-mail-INV-1'));
  expect(opened.mock.calls[0][0]).toMatch(/^mailto:ana@example\.com\?subject=Invoice%20INV-1&body=Hi%20Ana/);
});

it('works out mileage and a tax set-aside from your own numbers', () => {
  render(<CalculatorsSection />);
  fireEvent.press(screen.getByTestId('calc-mileage'));
  fireEvent.changeText(screen.getByTestId('calc-input-miles'), '100');
  fireEvent.changeText(screen.getByTestId('calc-input-rate'), '0.5');
  fireEvent.press(screen.getByTestId('calc-run'));
  expect(screen.getByTestId('calc-result')).toHaveTextContent(/^50\.00 for 100 miles/);
  fireEvent.press(screen.getByTestId('calc-setaside'));
  fireEvent.changeText(screen.getByTestId('calc-input-profit'), '1000');
  fireEvent.changeText(screen.getByTestId('calc-input-rate'), '25');
  fireEvent.press(screen.getByTestId('calc-run'));
  expect(screen.getByTestId('calc-result')).toHaveTextContent(/^Set aside 250\.00, leaving 750\.00/);
});

it('turns a lead into a client once', () => {
  usePractice.setState({ clients: [] });
  useLeads.setState({ byProject: {} });
  useLeads.getState().ingest([{ id: 'l1', url: 'https://example.com/post', title: 'Bakery needs a bookkeeper', source: 'reddit', place: 'r/smallbusiness', snippet: 'Help wanted' }], { query: 'bookkeeper' });
  render(<LeadQueueTab />);
  const [lead] = useLeads.getState().byProject.device;
  fireEvent.press(screen.getByTestId(`biz-leads-to-client-${lead.id}`));
  fireEvent.press(screen.getByTestId(`biz-leads-to-client-${lead.id}`));
  expect(usePractice.getState().clients.map((c) => [c.name, c.stage, c.contact])).toEqual([['Bakery needs a bookkeeper', 'lead', 'https://example.com/post']]);
  expect(screen.getByTestId(`biz-leads-note-${lead.id}`)).toHaveTextContent('A client with this name is already listed.');
});
