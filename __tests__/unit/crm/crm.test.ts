import { DAY, dueContacts, dueReason, findContact, logContact, newContact } from '../../../src/crm/contacts';
import { useContacts } from '../../../src/crm/contactStore';
import { runCrmTool } from '../../../src/crm/crmTool';

const T0 = Date.parse('2026-12-01T12:00:00Z');

describe('crm rules', () => {
  it('is due by a dated next step or by days without contact, longest wait first', () => {
    const a = newContact('Ada Cole', { role: 'client', everyDays: 14 }, T0);
    const b = logContact(newContact('Ben Ito', { everyDays: 30 }, T0 - 90 * DAY), 'lunch', T0 - 40 * DAY);
    const c = newContact('Cy Park', { nextStep: 'send the quote', nextDate: T0 - DAY }, T0 - 3 * DAY);
    const d = newContact('Di Fox', {}, T0 - 400 * DAY);
    const due = dueContacts([a, b, c, d], T0 + 15 * DAY);
    expect(due.map((x) => x.contact.name)).toEqual(['Ben Ito', 'Cy Park', 'Ada Cole']);
    expect(due[1].reason).toContain('send the quote');
    expect(dueContacts([a], T0 + 2 * DAY)).toEqual([]);
  });

  it('treats a step as due from the start of its day and keeps year-end dates ordered', () => {
    const endOfYear = newContact('Year End', { nextStep: 'file report', nextDate: Date.parse('2026-12-31T00:00:00Z') }, T0);
    expect(dueReason(endOfYear, Date.parse('2026-12-30T23:59:59Z'))).toBeNull();
    expect(dueReason(endOfYear, Date.parse('2026-12-31T00:00:00Z'))).toBe('file report (was due 2026-12-31)');
    const newYear = newContact('New Year', { nextStep: 'renew', nextDate: Date.parse('2027-01-01T00:00:00Z') }, T0);
    expect(dueReason(newYear, Date.parse('2026-12-31T23:59:59Z'))).toBeNull();
    expect(dueReason(newYear, Date.parse('2027-01-01T09:00:00Z'))).toBe('renew (was due 2027-01-01)');
  });

  it('finds a person by exact name or one partial match, not several', () => {
    const all = [newContact('Ada Cole'), newContact('Ada Lane'), newContact('Ben Ito')];
    expect(findContact(all, 'ben')?.name).toBe('Ben Ito');
    expect(findContact(all, 'ada')).toBeNull();
    expect(findContact(all, 'ada cole')?.name).toBe('Ada Cole');
  });

  it('keeps the newest 40 notes', () => {
    let c = newContact('Ada');
    for (let i = 0; i < 45; i++) c = logContact(c, `note ${i}`, T0 + i * DAY);
    expect(c.notes).toHaveLength(40);
    expect(c.notes[39]).toContain('note 44');
  });
});

describe('people_crm tool', () => {
  beforeEach(() => useContacts.setState({ contacts: [] }));

  it('adds, logs, sets a next step, shows and lists', async () => {
    expect(await runCrmTool({ action: 'add', name: 'Ada Cole', role: 'client', every_days: 14 })).toBe('Saved Ada Cole.');
    expect(await runCrmTool({ action: 'add', name: 'ada cole' })).toBe('Ada Cole is already saved.');
    expect(await runCrmTool({ action: 'log', name: 'ada', note: 'asked about the audit' })).toBe('Logged a contact with Ada Cole.');
    expect(await runCrmTool({ action: 'next', name: 'Ada', next_step: 'send the audit plan', next_date: '2099-01-01' })).toBe('Next step for Ada Cole saved.');
    const shown = await runCrmTool({ action: 'show', name: 'Ada' });
    expect(shown).toContain('Next: send the audit plan');
    expect(shown).toContain('asked about the audit');
    expect(await runCrmTool({ action: 'list' })).toContain('Ada Cole (client)');
    expect(await runCrmTool({ action: 'due' })).toBe('Nobody is due.');
  });

  it('uses a frozen clock and lists steps due on 20 and 24 December, but not a step in the new year', async () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date('2026-12-24T12:00:00Z'));
      await runCrmTool({ action: 'add', name: 'Overdue Person' });
      await runCrmTool({ action: 'next', name: 'Overdue Person', next_step: 'send invoice', next_date: '2026-12-20' });
      await runCrmTool({ action: 'add', name: 'Due Today' });
      await runCrmTool({ action: 'next', name: 'Due Today', next_step: 'call back', next_date: '2026-12-24' });
      await runCrmTool({ action: 'add', name: 'New Year' });
      await runCrmTool({ action: 'next', name: 'New Year', next_step: 'file report', next_date: '2027-01-02' });
      const due = await runCrmTool({ action: 'due' });
      expect(due).toBe('Overdue Person: send invoice (was due 2026-12-20)\nDue Today: call back (was due 2026-12-24)');
      jest.setSystemTime(new Date('2027-01-03T12:00:00Z'));
      const afterNewYear = await runCrmTool({ action: 'due' });
      expect(afterNewYear).toContain('New Year: file report (was due 2027-01-02)');
      expect(afterNewYear).toContain('Overdue Person: send invoice (was due 2026-12-20)');
    } finally {
      jest.useRealTimers();
    }
  });

  it('says so when a name matches nobody or needs a name', async () => {
    expect(await runCrmTool({ action: 'log', name: 'Zed', note: 'x' })).toMatch(/No single person matches "Zed"/);
    await expect(runCrmTool({ action: 'log' })).rejects.toThrow('Missing required parameter: name');
  });

  it('refuses impossible dates, negative check-in days and empty log notes', async () => {
    await runCrmTool({ action: 'add', name: 'Ada Cole' });
    await expect(runCrmTool({ action: 'next', name: 'Ada', next_step: 'call', next_date: '2026-02-30' })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(runCrmTool({ action: 'next', name: 'Ada', next_step: 'call', next_date: '2099-01-01' })).resolves.toContain('Next step for Ada Cole saved.');
    await expect(runCrmTool({ action: 'add', name: 'Ben Ito', every_days: -2 })).rejects.toThrow(/every_days/);
    await expect(runCrmTool({ action: 'add', name: 'Cara Lane', next_date: 'not-a-date' })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(runCrmTool({ action: 'log', name: 'Ada', note: '   ' })).rejects.toThrow(/note/i);
    await expect(runCrmTool({ action: 'next', name: 'Ada' })).rejects.toThrow(/next_step/);
    expect(useContacts.getState().contacts.map((c) => c.name)).toEqual(['Ada Cole']);
    expect(useContacts.getState().contacts[0].nextDate).toBe(Date.parse('2099-01-01T00:00:00Z'));
    expect(useContacts.getState().contacts[0].notes).toEqual([]);
  });
});
