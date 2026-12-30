jest.mock('../../src/services/pdf/pdfExport', () => ({ writePdf: jest.fn(async () => '/tmp/x.pdf') }));
jest.mock('../../src/atlasTools/deviceTools', () => ({ openFile: jest.fn(async () => 'Opened') }));
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { PracticeScreen } from '../../src/practice/PracticeScreen';
import { usePractice } from '../../src/practice/practiceStore';
import { nextDue, dayText, parseDay } from '../../src/practice/clients';

beforeEach(() => usePractice.setState({ clients: [], removed: [] }));

const addClient = (screen: ReturnType<typeof render>, name: string) => {
  fireEvent.changeText(screen.getByTestId('practice-client-name'), name);
  fireEvent.press(screen.getByTestId('practice-client-add'));
};

it('repeats a deadline once ticked and follows an invoice from Today until it is paid', async () => {
  const screen = render(<PracticeScreen />);
  addClient(screen, 'Maple Bakery');
  fireEvent.changeText(screen.getByTestId('client-deadline-label'), 'Sales tax');
  fireEvent.changeText(screen.getByTestId('client-deadline-date'), dayText(Date.now() + 86400000));
  fireEvent.press(screen.getByTestId('client-repeat-monthly'));
  fireEvent.press(screen.getByTestId('client-deadline-add'));
  const first = usePractice.getState().clients[0].deadlines[0].id;
  fireEvent.press(screen.getByTestId(`client-deadline-${first}`));
  // Unticking and ticking again must not add a third date.
  fireEvent.press(screen.getByTestId(`client-deadline-${first}`));
  fireEvent.press(screen.getByTestId(`client-deadline-${first}`));
  expect(usePractice.getState().clients[0].deadlines).toHaveLength(2);

  fireEvent.changeText(screen.getByTestId('client-fee'), '60');
  fireEvent(screen.getByTestId('client-fee'), 'blur');
  fireEvent.changeText(screen.getByTestId('client-minutes'), '90');
  fireEvent.press(screen.getByTestId('client-log-time'));
  fireEvent.press(screen.getByTestId('client-invoice'));
  await waitFor(() => expect(screen.getByText(/^Unpaid .* 90\.00/)).toBeTruthy());

  fireEvent.press(screen.getByTestId('practice-tab-today'));
  expect(screen.getByText('Owed to you: 90.00')).toBeTruthy();
  fireEvent.press(screen.getByText(/^Maple Bakery: 90\.00, sent/));
  fireEvent.press(screen.getByText(/^Unpaid/));
  fireEvent.press(screen.getByTestId('practice-tab-today'));
  expect(screen.getByText('No unpaid invoices.')).toBeTruthy();
});

it('keeps the chosen day of the month across short months', () => {
  const feb = nextDue(parseDay('2027-01-31')!, 'monthly', 31);
  expect(dayText(feb)).toBe('2027-02-28');
  expect(dayText(nextDue(feb, 'monthly', 31))).toBe('2027-03-31');
});
