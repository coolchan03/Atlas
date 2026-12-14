jest.mock('../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../src/services/pdf/pdfExport', () => ({ writePdf: jest.fn(async () => '/tmp/x.pdf') }));
jest.mock('../../src/atlasTools/deviceTools', () => ({ openFile: jest.fn(async () => undefined) }));
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { PracticeScreen } from '../../src/practice/PracticeScreen';
import { usePractice } from '../../src/practice/practiceStore';
import { writePdf } from '../../src/services/pdf/pdfExport';

beforeEach(() => usePractice.setState({ clients: [], business: '', setupDone: [], idealClient: '' }));

it('adds a client, logs time and makes an invoice that marks the time billed', async () => {
  const screen = render(<PracticeScreen />);
  expect(screen.getByTestId('practice-empty')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('practice-client-name'), 'Lakeside Diner');
  fireEvent.press(screen.getByTestId('practice-client-add'));
  expect(screen.getByTestId(`client-detail-${usePractice.getState().clients[0].id}`)).toBeTruthy();
  expect(usePractice.getState().clients[0].name).toBe('Lakeside Diner');
  fireEvent.press(screen.getByTestId('client-stage-active'));
  expect(usePractice.getState().clients[0].stage).toBe('active');
  fireEvent.changeText(screen.getByTestId('client-fee'), '90');
  fireEvent(screen.getByTestId('client-fee'), 'blur');
  fireEvent.changeText(screen.getByTestId('client-minutes'), '90');
  fireEvent.changeText(screen.getByTestId('client-time-note'), 'Reconcile March');
  fireEvent.press(screen.getByTestId('client-log-time'));
  expect(screen.getByTestId('client-invoice-total').props.children).toContain('135.00');
  fireEvent.press(screen.getByTestId('client-invoice'));
  await waitFor(() => expect(writePdf).toHaveBeenCalled());
  await waitFor(() => expect(usePractice.getState().clients[0].hours.every((h) => h.billed)).toBe(true));
});

it('adds a deadline and shows it on the deadlines tab', () => {
  const screen = render(<PracticeScreen />);
  fireEvent.changeText(screen.getByTestId('practice-client-name'), 'Acme');
  fireEvent.press(screen.getByTestId('practice-client-add'));
  expect(screen.getByTestId(`client-detail-${usePractice.getState().clients[0].id}`)).toBeTruthy();
  const soon = new Date(Date.now() + 5 * 86400000);
  fireEvent.changeText(screen.getByTestId('client-deadline-label'), 'Quarterly estimate');
  fireEvent.changeText(screen.getByTestId('client-deadline-date'), `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`);
  fireEvent.press(screen.getByTestId('client-deadline-add'));
  expect(usePractice.getState().clients[0].deadlines).toHaveLength(1);
  fireEvent.press(screen.getByTestId('practice-tab-deadlines'));
  expect(screen.getByText(/Quarterly estimate/)).toBeTruthy();
});

it('works out prices on the pricing tab', () => {
  const screen = render(<PracticeScreen />);
  fireEvent.press(screen.getByTestId('practice-tab-pricing'));
  expect(screen.getByTestId('pricing-hourly').props.children).toMatch(/Hourly rate: [\d,]+\.\d\d/);
  fireEvent.changeText(screen.getByTestId('pricing-hours'), '0');
  expect(screen.queryByTestId('pricing-hourly')).toBeNull();
});

it('keeps commas while services are typed, and asks before removing a deadline or the client', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.find((b) => b.text === 'Remove')?.onPress?.(); });
  const screen = render(<PracticeScreen />);
  fireEvent.changeText(screen.getByTestId('practice-client-name'), 'Birch Studio');
  fireEvent.press(screen.getByTestId('practice-client-add'));
  fireEvent.changeText(screen.getByTestId('client-services'), 'Bookkeeping, ');
  expect(screen.getByTestId('client-services').props.value).toBe('Bookkeeping, ');
  fireEvent.changeText(screen.getByTestId('client-services'), 'Bookkeeping, Payroll');
  fireEvent(screen.getByTestId('client-services'), 'blur');
  expect(usePractice.getState().clients[0].services).toEqual(['Bookkeeping', 'Payroll']);
  fireEvent.changeText(screen.getByTestId('client-deadline-label'), 'Sales tax');
  fireEvent.changeText(screen.getByTestId('client-deadline-date'), '2030-01-15');
  fireEvent.press(screen.getByTestId('client-deadline-add'));
  const [d] = usePractice.getState().clients[0].deadlines;
  fireEvent(screen.getByTestId(`client-deadline-${d.id}`), 'longPress');
  expect(usePractice.getState().clients[0].deadlines).toHaveLength(0);
  fireEvent.press(screen.getByTestId('client-remove'));
  expect(alert).toHaveBeenCalledWith('Remove this client?', expect.any(String), expect.any(Array));
  expect(usePractice.getState().clients).toHaveLength(0);
  alert.mockRestore();
});
