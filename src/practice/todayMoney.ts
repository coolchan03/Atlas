/** Extra lines for Today's money box: what is left after expenses, how old unpaid money is, and who pays the most. */
import { money, type Client } from './clients';
import { aging, topClients } from './clientWork';

export function moneyExtras(clients: Client[], of: { year: number; paidCents: number; expenses: number; now: number }): string[] {
  const { year, paidCents, expenses, now } = of;
  const out: string[] = [];
  if (paidCents && expenses) out.push(`Paid invoices less expenses: ${money(paidCents - Math.round(expenses * 100))}.`);
  const old = aging(clients, now);
  if (old.upTo60 || old.over60) out.push(`Unpaid by age: ${money(old.upTo30)} up to 30 days, ${money(old.upTo60)} 31 to 60 days, ${money(old.over60)} over 60 days.`);
  const top = topClients(clients, year);
  if (top.length > 1) out.push(`Most invoiced: ${top.map((t) => `${t.name} ${money(t.cents)}`).join(', ')}.`);
  return out;
}
