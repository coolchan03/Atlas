/**
 * Reminders for the people list: each person's next due moment (a dated next step, or the day a check-in comes round) becomes
 * a phone notification at 9 in the morning that day, through the same alarm service as scheduled tasks. Pure, so it is tested
 * without the phone. Quiet hours hold a reminder until they end.
 */
import { DAY, type Contact } from './contacts';
import { heldUntilAfterQuiet, DEFAULT_QUIET_HOURS, type QuietHours } from '../schedule/quietHours';

export interface PersonAlarm { id: string; at: number; title: string; body: string }

const REMIND_HOUR = 9;
const MAX_ALARMS = 50;

/** 9 in the morning on the day of `at`, local time. */
const morningOf = (at: number): number => {
  const d = new Date(at);
  d.setHours(REMIND_HOUR, 0, 0, 0);
  return d.getTime();
};

/** The person's next reminder after `now`, or null when nothing is coming up. */
export function nextPersonAlarm(c: Contact, now: number): PersonAlarm | null {
  const options: PersonAlarm[] = [];
  if (c.nextStep && c.nextDate !== undefined) {
    const at = morningOf(c.nextDate);
    if (at > now) options.push({ id: `person:${c.id}:step:${at}`, at, title: `Next step with ${c.name}`, body: `${c.nextStep}. Tap to open Atlantis.` });
  }
  if (c.everyDays > 0) {
    const at = morningOf((c.lastContact ?? c.createdAt) + c.everyDays * DAY);
    if (at > now) options.push({ id: `person:${c.id}:checkin:${at}`, at, title: `Check in with ${c.name}`, body: `It has been ${c.everyDays} days. Tap to open Atlantis.` });
  }
  return options.sort((a, b) => a.at - b.at)[0] ?? null;
}

/** One reminder per person, soonest first, held past quiet hours. */
export function peopleAlarms(contacts: Contact[], now: number, quiet: QuietHours = DEFAULT_QUIET_HOURS): PersonAlarm[] {
  return contacts
    .map((c) => nextPersonAlarm(c, now))
    .filter((a): a is PersonAlarm => a !== null)
    .map((a) => ({ ...a, at: heldUntilAfterQuiet(quiet, a.at) }))
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_ALARMS);
}
