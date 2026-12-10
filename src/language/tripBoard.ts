/**
 * The vacation board for one trip. It replaces the regular course board while a trip is the active one: a short
 * culture and language introduction first, then one square per phrase section of the trip plan, then a checkpoint.
 * How much the person already knows (their answer to the level question) decides which squares are left out.
 * Pure, so the board is tested without a device.
 */
import type { Space } from './board';
import type { TripPlan } from './tripPlanner';

export type TripLevel = 'new' | 'some' | 'comfortable';

export const TRIP_LEVELS: { id: TripLevel; label: string; detail: string }[] = [
  { id: 'new', label: 'Almost nothing', detail: 'Start from hello. Every phrase section, with the culture introduction first.' },
  { id: 'some', label: 'A little', detail: 'Every phrase section, with the culture introduction first.' },
  { id: 'comfortable', label: 'Quite a lot', detail: 'Skip the introduction and the greetings. Go straight to travel and the rest.' },
];

/** Sections a person who knows a little already can skip: the ones that only repeat greetings and numbers. */
const GREETING_SECTION = /greet|basic|hello|number/i;

export function tripKey(tripId: string, step: string): string {
  return `trip:${tripId}:${step}`;
}

export function tripBoardFor(tripId: string, plan: TripPlan, level: TripLevel): Space[] {
  const out: Space[] = [];
  if (level !== 'comfortable') {
    out.push({ key: tripKey(tripId, 'intro'), kind: 'intro', title: 'Culture and language', icon: 'globe' });
  }
  plan.sections.forEach((section, i) => {
    if (level === 'comfortable' && GREETING_SECTION.test(section.title)) return;
    out.push({ key: tripKey(tripId, `section-${i}`), kind: 'trip', title: section.title, icon: 'map' });
  });
  out.push({ key: tripKey(tripId, 'check'), kind: 'checkpoint', title: 'Trip check', icon: 'flag' });
  return out;
}

/** The section index behind a trip square's key, or null for the intro and the check. */
export function sectionIndexOf(key: string): number | null {
  const m = /:section-(\d+)$/.exec(key);
  return m ? Number(m[1]) : null;
}
