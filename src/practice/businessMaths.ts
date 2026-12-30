/** Small-business sums. Pure; every answer is arithmetic on the numbers the person typed. */
export interface Calculator { id: string; label: string; inputs: Array<{ key: string; label: string }>; run: (v: Record<string, number>) => string }

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const need = (ok: boolean, why: string) => { if (!ok) throw new Error(why); };

export const CALCULATORS: Calculator[] = [
  { id: 'breakeven', label: 'Break-even', inputs: [{ key: 'fixed', label: 'Fixed costs a month' }, { key: 'price', label: 'Price for one sale' }, { key: 'cost', label: 'Cost of one sale' }],
    run: (v) => { need(v.price > v.cost, 'The price has to be above the cost of one sale.'); const units = Math.ceil(v.fixed / (v.price - v.cost)); return `${units.toLocaleString('en-US')} sales a month cover your fixed costs (${money(units * v.price)} in revenue).`; } },
  { id: 'margin', label: 'Margin and markup', inputs: [{ key: 'price', label: 'Price' }, { key: 'cost', label: 'Cost' }],
    run: (v) => { need(v.price > 0 && v.cost > 0, 'Price and cost have to be above zero.'); const profit = v.price - v.cost; return `Profit ${money(profit)}. Margin ${((profit / v.price) * 100).toFixed(1)}%, markup ${((profit / v.cost) * 100).toFixed(1)}%.`; } },
  { id: 'runway', label: 'Cash runway', inputs: [{ key: 'cash', label: 'Cash available' }, { key: 'out', label: 'Spending a month' }, { key: 'in', label: 'Income a month' }],
    run: (v) => { const burn = v.out - v.in; return burn <= 0 ? `Income covers spending, with ${money(-burn)} left over a month.` : `${(v.cash / burn).toFixed(1)} months at ${money(burn)} a month more going out than coming in.`; } },
  { id: 'salestax', label: 'Sales tax', inputs: [{ key: 'amount', label: 'Amount before tax' }, { key: 'rate', label: 'Tax rate %' }],
    run: (v) => `Tax ${money((v.amount * v.rate) / 100)}, total ${money(v.amount * (1 + v.rate / 100))}. Check the rate and what is taxable where you sell.` },
  { id: 'mileage', label: 'Mileage', inputs: [{ key: 'miles', label: 'Miles driven for work' }, { key: 'rate', label: 'Your rate per mile' }],
    run: (v) => `${money(v.miles * v.rate)} for ${v.miles.toLocaleString('en-US')} miles. Use the rate your tax authority or your client allows for the year, and keep a log of each trip.` },
  { id: 'setaside', label: 'Tax set-aside', inputs: [{ key: 'profit', label: 'Profit so far' }, { key: 'rate', label: 'Share to set aside %' }],
    run: (v) => `Set aside ${money((v.profit * v.rate) / 100)}, leaving ${money(v.profit * (1 - v.rate / 100))}. This only multiplies your two numbers. Work out the real rate from your return or with a tax preparer.` },
  { id: 'loan', label: 'Loan payment', inputs: [{ key: 'amount', label: 'Amount borrowed' }, { key: 'rate', label: 'Yearly interest %' }, { key: 'months', label: 'Months to repay' }],
    run: (v) => { need(v.months >= 1, 'Give the number of months.'); const r = v.rate / 1200; const pay = r ? (v.amount * r) / (1 - (1 + r) ** -v.months) : v.amount / v.months; return `${money(pay)} a month, ${money(pay * v.months - v.amount)} interest in total.`; } },
];

/** Reads the typed boxes and runs one calculator. Throws a sentence when a number is missing. */
export function calculate(calc: Calculator, typed: Record<string, string>): string {
  const values: Record<string, number> = {};
  for (const input of calc.inputs) {
    const text = (typed[input.key] ?? '').replace(/[$,%\s]/g, '');
    const n = Number(text);
    need(text !== '' && Number.isFinite(n) && n >= 0, `Enter ${input.label.toLowerCase()} as a number.`);
    values[input.key] = n;
  }
  return calc.run(values);
}
