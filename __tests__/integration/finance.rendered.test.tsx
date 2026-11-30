/** Budgets and bills: a bill that has come due is added once (and not again if the entry is deleted), budgets show what is left and what is over, and a bad bill is refused. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

it('adds due bills once, shows budgets against spending, and refuses a bad bill', () => {
  installNativeBoundary({ fs: true });
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask', 'nextTick'] });
  jest.setSystemTime(new Date(2026, 5, 20, 12)); // 20 June 2026
  const rtl = requireRTL();
  const React = require('react');
  const { FinanceScreen } = require('../../src/expenses/FinanceScreen');
  const { useExpenses } = require('../../src/expenses/store');
  useExpenses.setState({ expenses: [{ id: 'g', date: '2026-06-05', merchant: 'Corner Market', category: 'Groceries', amount: 90 }, { id: 'f', date: '2026-06-10', merchant: 'Cinema', category: 'Fun', amount: 20 }], budgets: { Groceries: 100, Fun: 50 }, bills: [], appliedBills: [] });
  const view = rtl.render(React.createElement(FinanceScreen));
  expect(view.getByTestId('fin-spent').props.children.join('')).toMatch(/Spent 110\.00 of 150\.00 budgeted/);
  expect(view.getByTestId('fin-guess').props.children.join('')).toMatch(/Estimate for the whole month at this pace: 165\.00/); // 110 / 20 days * 30
  expect(view.getByText(/Groceries: 90\.00 of 100\.00 \(90%\)/)).toBeTruthy();
  expect(view.getByText('10.00 left')).toBeTruthy();

  // A bill added today is not back-filled (last month's phone bill may already be entered by hand).
  rtl.fireEvent.changeText(view.getByTestId('fin-bill-name'), 'Phone');
  rtl.fireEvent.changeText(view.getByTestId('fin-bill-amount'), '30');
  rtl.fireEvent.changeText(view.getByTestId('fin-bill-day'), '15');
  rtl.fireEvent.press(view.getByTestId('fin-bill-add'));
  const phone = () => useExpenses.getState().expenses.filter((e: { merchant: string }) => e.merchant === 'Phone');
  expect(phone()).toHaveLength(0);
  // A bill that has existed since May comes due for May and June, once each; a deleted entry does not come back.
  useExpenses.setState((st: any) => ({ bills: st.bills.map((x: any) => ({ ...x, startsOn: '2026-05-01' })) }));
  expect(useExpenses.getState().applyBills()).toBe(2);
  expect(phone().map((e: { date: string }) => e.date).sort()).toEqual(['2026-05-15', '2026-06-15']);
  useExpenses.getState().remove(phone()[0].id);
  expect(useExpenses.getState().applyBills()).toBe(0);
  expect(phone()).toHaveLength(1);

  // Upcoming: a bill on the 25th shows; a bad day is refused.
  rtl.fireEvent.changeText(view.getByTestId('fin-bill-name'), 'Rent');
  rtl.fireEvent.changeText(view.getByTestId('fin-bill-amount'), '500');
  rtl.fireEvent.changeText(view.getByTestId('fin-bill-day'), '31');
  rtl.fireEvent.press(view.getByTestId('fin-bill-add'));
  expect(view.getByTestId('fin-error').props.children).toMatch(/day must be from 1 to 28/);
  rtl.fireEvent.changeText(view.getByTestId('fin-bill-day'), '25');
  rtl.fireEvent.press(view.getByTestId('fin-bill-add'));
  expect(view.getByTestId('fin-upcoming').props.children.join('')).toMatch(/2026-06-25: Rent 500\.00/);
  expect(useExpenses.getState().bills).toHaveLength(2);
  jest.useRealTimers();
});
