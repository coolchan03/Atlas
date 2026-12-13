import { nextPersonAlarm, peopleAlarms } from '../../../src/crm/crmReminders';
import { DAY, newContact } from '../../../src/crm/contacts';

const at = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h).getTime();

describe('people reminders', () => {
  const now = at(2026, 12, 13, 12);

  it('reminds at 9 in the morning on the day of a dated next step', () => {
    const c = { ...newContact('Sam', { nextStep: 'Send the quote', nextDate: at(2026, 12, 15) }, now) };
    const alarm = nextPersonAlarm(c, now);
    expect(alarm?.at).toBe(at(2026, 12, 15, 9));
    expect(alarm?.title).toBe('Next step with Sam');
    expect(alarm?.body).toContain('Send the quote');
  });

  it('reminds when a check-in comes round, and not for one already past', () => {
    const c = { ...newContact('Ana', { everyDays: 7 }, now), lastContact: now - 2 * DAY };
    expect(nextPersonAlarm(c, now)?.title).toBe('Check in with Ana');
    const overdue = { ...newContact('Old', { everyDays: 1 }, now), lastContact: now - 5 * DAY };
    expect(nextPersonAlarm(overdue, now)).toBeNull();
  });

  it('lists one reminder per person, soonest first, and holds one inside quiet hours', () => {
    const a = newContact('Later', { nextStep: 'Call', nextDate: at(2026, 12, 20) }, now);
    const b = newContact('Sooner', { nextStep: 'Text', nextDate: at(2026, 12, 14) }, now);
    expect(peopleAlarms([a, b], now).map((x) => x.title)).toEqual(['Next step with Sooner', 'Next step with Later']);
    const quiet = { enabled: true, startMinute: 8 * 60, endMinute: 10 * 60 };
    expect(peopleAlarms([b], now, quiet)[0].at).toBe(at(2026, 12, 14, 10));
  });
});
