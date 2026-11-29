/**
 * Expenses: a photographed receipt is read by the model's eyes (the device boundary), parsed and checked in code, filled into the form with a
 * guessed category the person can change, saved, totalled by month and category, compared with the month before, and deleted after a yes.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));
const mockSees = { reply: '' };
jest.mock('../../src/services/llm', () => ({ llmService: { supportsVision: () => true, generateResponse: jest.fn(async () => mockSees.reply) } }));
jest.mock('../../src/atlasTools/models', () => ({ ensureTextModel: jest.fn(async () => undefined) }));
jest.mock('../../src/services/llmJobQueue', () => ({ runBackgroundJob: (fn: () => unknown) => fn() }));

it('scans a receipt into an entry, keeps the totals honest, and shows the month by category', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const RN = require('react-native');
  const { ExpensesScreen } = require('../../src/expenses/ExpensesScreen');
  const { useExpenses } = require('../../src/expenses/store');
  const month = new Date().toISOString().slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const last = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}-15`;
  useExpenses.setState({ expenses: [{ id: 'old', date: last, merchant: 'Corner Market', category: 'Groceries', amount: 50 }] });
  const view = rtl.render(React.createElement(ExpensesScreen));
  expect(view.getByText('Nothing saved for this month.')).toBeTruthy();

  // The receipt's total does not match its items: the form is filled and the mismatch is reported.
  mockSees.reply = ['Green Valley Market', `Date ${month}-03`, 'Milk 2.50', 'Bread 3.00', 'Eggs 4.20', 'Subtotal 9.70', 'Tax 0.00', 'Total 12.70'].join('\n');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('workflow-photo-library')); });
  expect(view.getByTestId('exp-merchant').props.value).toBe('Green Valley Market');
  expect(view.getByTestId('exp-amount').props.value).toBe('12.70');
  expect(view.getByTestId('exp-date').props.value).toBe(`${month}-03`);
  expect(view.getAllByTestId('exp-check').map((n) => String(n.props.children)).join(' ')).toMatch(/Subtotal plus tax is 9\.70 but the total says 12\.70/);
  rtl.fireEvent.changeText(view.getByTestId('exp-amount'), '9.70'); // the person fixes it after looking at the receipt
  rtl.fireEvent.press(view.getByTestId('exp-save'));
  expect(view.getByTestId('exp-total').props.children.join('')).toMatch(/Spent: 9\.70 in 1 entry/);
  expect(view.getByTestId('exp-cat-Groceries').props.children.join('')).toMatch(/Groceries: 9\.70 \(100%\)/);
  expect(view.getByTestId('exp-change').props.children.join('')).toMatch(/81% less than the month before \(50\.00\)/);

  // Typing one in by hand: a bad amount is refused, a good one is added and the shares are worked out.
  rtl.fireEvent.changeText(view.getByTestId('exp-merchant'), 'Metro Transit');
  rtl.fireEvent.changeText(view.getByTestId('exp-amount'), 'abc');
  rtl.fireEvent.press(view.getByTestId('exp-save'));
  expect(view.getByTestId('exp-error').props.children).toMatch(/amount must be a number/);
  rtl.fireEvent.changeText(view.getByTestId('exp-amount'), '10,30');
  rtl.fireEvent.press(view.getByTestId('exp-pick-Transport'));
  rtl.fireEvent.changeText(view.getByTestId('exp-date'), `${month}-04`);
  rtl.fireEvent.press(view.getByTestId('exp-save'));
  expect(view.getByTestId('exp-total').props.children.join('')).toMatch(/Spent: 20\.00 in 2 entries/);
  expect(view.getByTestId('exp-cat-Transport').props.children.join('')).toMatch(/Transport: 10\.30 \(52%\)/);

  // Earlier month, then delete after a yes.
  rtl.fireEvent.press(view.getByTestId('exp-prev'));
  expect(view.getByTestId('exp-total').props.children.join('')).toMatch(/Spent: 50\.00 in 1 entry/);
  const alert = jest.spyOn(RN.Alert, 'alert').mockImplementation(((_t: string, _m: unknown, buttons: any) => { buttons?.find((b: any) => b.text === 'Delete')?.onPress?.(); }) as any);
  rtl.fireEvent.press(view.getByTestId('exp-del-old'));
  expect(alert).toHaveBeenCalled();
  expect(useExpenses.getState().expenses.find((e: { id: string }) => e.id === 'old')).toBeUndefined();
});
