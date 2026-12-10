import { invoicePdf, invoiceTotal } from '../../../src/accounting/invoicePdf';

const invoice = {
  company: 'Example Studio',
  ref: 'INV-2026-007',
  date: '2026-12-01',
  currency: 'CURRENCY:USD',
  party: 'Customer (Acme) Ltd',
  lines: [
    { description: 'Design work', accountId: 'a', amount: '1000.00', taxAccountId: 't', taxAmount: '75.00' },
    { description: 'Hosting', accountId: 'b', amount: '250.50' },
  ],
};

test('the invoice PDF contains the invoice number and the exact total', () => {
  const total = invoiceTotal(invoice.lines);
  expect(total).toBe('1325.50');
  const pdf = invoicePdf(invoice);
  expect(pdf.startsWith('%PDF-1.4')).toBe(true);
  expect(pdf).toContain('Invoice INV-2026-007');
  expect(pdf).toContain(`Total ${total} USD`);
});
