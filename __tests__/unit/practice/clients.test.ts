import { DAY, addDeadline, deadlinesSoon, dueWords, duration, invoiceDraft, invoiceText, logTime, markBilled, money, newClient, parseDay, pipeline, practiceAlarms, startOfDay, toCents } from '../../../src/practice/clients';
import { DEFAULT_LETTER_TEMPLATE, INTAKE_TEMPLATES, SETUP_CHECKLIST, fillTemplate, intakeText, pricing } from '../../../src/practice/practiceKit';

const NOW = new Date(2027, 0, 10, 12).getTime();

describe('amounts and dates', () => {
  it('reads plain money amounts as cents', () => {
    expect(toCents('85')).toBe(8500);
    expect(toCents('$1,200.5')).toBe(120050);
    expect(toCents('12.345')).toBeNull();
    expect(toCents('abc')).toBeNull();
    expect(money(123456)).toBe('1,234.56');
    expect(money(-5)).toBe('-0.05');
  });
  it('reads real dates only', () => {
    expect(parseDay('2027-04-15')).toBe(new Date(2027, 3, 15).getTime());
    expect(parseDay('2027-02-30')).toBeNull();
    expect(parseDay('04/15/2027')).toBeNull();
  });
  it('writes durations', () => {
    expect(duration(90)).toBe('1 h 30 min');
    expect(duration(45)).toBe('45 min');
    expect(duration(0)).toBe('0 min');
  });
});

describe('clients', () => {
  it('needs a name and checks logged time', () => {
    expect(() => newClient('  ')).toThrow();
    const c = newClient('  Lakeside   Diner ');
    expect(c.name).toBe('Lakeside Diner');
    expect(() => logTime(c, { minutes: 0, note: 'x' })).toThrow();
    expect(() => logTime(c, { minutes: 1.5, note: 'x' })).toThrow();
    expect(() => addDeadline(c, ' ', NOW)).toThrow();
  });

  it('bills unbilled hours at the hourly rate, then marks them billed', () => {
    let c = newClient('Acme', { billing: 'hourly', feeCents: 9000 }, NOW);
    c = logTime(c, { minutes: 90, note: 'Reconcile March', day: NOW });
    c = logTime(c, { minutes: 20, note: '', day: NOW });
    const d = invoiceDraft(c);
    expect(d.lines.map((l) => l.cents)).toEqual([13500, 3000]);
    expect(d.totalCents).toBe(16500);
    expect(invoiceText(c, { from: 'Jordan Books', ref: 'INV-1', now: NOW })).toContain('**Total: 165.00**');
    expect(invoiceDraft(markBilled(c)).totalCents).toBe(0);
  });

  it('bills a monthly fee as one line', () => {
    const c = newClient('Acme', { billing: 'monthly', feeCents: 50000, services: ['Bookkeeping'] });
    expect(invoiceDraft(c, 'March 2027')).toEqual({ lines: [{ text: 'Bookkeeping for March 2027', cents: 50000 }], totalCents: 50000 });
  });

  it('lists deadlines due soon, overdue first, and skips done ones', () => {
    let a = newClient('A');
    a = addDeadline(a, 'Q1 estimate', NOW + 5 * DAY);
    a = addDeadline(a, 'Payroll report', NOW - 2 * DAY);
    a = addDeadline(a, 'Far away', NOW + 60 * DAY);
    const b = { ...addDeadline(newClient('B'), 'Done one', NOW), deadlines: [] };
    const due = deadlinesSoon([a, b], NOW);
    expect(due.map((d) => d.deadline.label)).toEqual(['Payroll report', 'Q1 estimate']);
    expect(due.map((d) => d.days)).toEqual([-2, 5]);
    expect(dueWords(-1)).toBe('1 day overdue');
    expect(dueWords(0)).toBe('due today');
    expect(dueWords(5)).toBe('due in 5 days');
  });

  it('sets reminders 3 days before and on the day at 9, only in the future', () => {
    const c = addDeadline(newClient('A'), 'Q1 estimate', NOW + 10 * DAY);
    const alarms = practiceAlarms([c], NOW);
    expect(alarms).toHaveLength(2);
    expect(alarms[0].at).toBe(startOfDay(NOW + 10 * DAY) - 3 * DAY + 9 * 3600000);
    expect(alarms[1].body).toContain('Due today');
    expect(practiceAlarms([c], NOW + 20 * DAY)).toHaveLength(0);
  });

  it('counts the pipeline', () => {
    expect(pipeline([newClient('a'), newClient('b', { stage: 'active' })])).toEqual({ lead: 1, proposal: 0, active: 1, past: 0 });
  });
});

describe('practice kit', () => {
  it('fills a letter and leaves unknown or missing parts in brackets', () => {
    const c = newClient('Lakeside Diner', { services: ['Monthly bookkeeping'], billing: 'monthly', feeCents: 45000 });
    const out = fillTemplate(`${DEFAULT_LETTER_TEMPLATE}\n{{unknown}}`, c, { name: 'Jordan', business: '', now: NOW });
    expect(out).toContain('Lakeside Diner');
    expect(out).toContain('- Monthly bookkeeping');
    expect(out).toContain('[your business name]');
    expect(out).toContain('[unknown]');
    expect(out).not.toMatch(/\{\{/);
  });

  it('has intake templates for each service and sources on official steps', () => {
    expect(INTAKE_TEMPLATES.map((t) => t.id)).toEqual(expect.arrayContaining(['bookkeeping', 'tax', 'consulting']));
    expect(intakeText(INTAKE_TEMPLATES[0], 'Acme', 'Jordan')).toContain('Acme');
    for (const s of SETUP_CHECKLIST.filter((x) => x.source)) expect(s.source!.url).toMatch(/^https:\/\/www\.(sba|irs)\.gov\//);
  });

  it('works out an hourly rate, a package and break-even', () => {
    const p = pricing({ targetIncomeCents: 6000000, yearlyCostsCents: 600000, billableHoursPerWeek: 25, weeksPerYear: 46 });
    expect(p.billableHours).toBe(1150);
    expect(p.hourlyCents).toBe(5740);
    expect(p.monthlyPackage(5)).toBe(28700);
    expect(p.clientsToBreakEven(28700)).toBe(2);
    expect(p.clientsToBreakEven(0)).toBeNull();
    expect(() => pricing({ targetIncomeCents: 1, yearlyCostsCents: 1, billableHoursPerWeek: 0, weeksPerYear: 46 })).toThrow();
  });
});
