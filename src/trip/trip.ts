/**
 * Planning a trip by code, so it works with no internet: places with a position are put in a walking-order chain and cut into days by how
 * many hours a day allows (visits plus the time to get between them, from straight-line distance and the travel mode), places without a
 * position follow in the order given, and a packing list comes from rules (days, month, activities). The AI may suggest places, but it
 * never decides the route or the times. Straight-line distance is an estimate: real roads and paths are longer.
 */
import { distanceM } from '../atlasMaps/maps';

export interface Place { id: string; name: string; lat?: number; lon?: number; minutes: number; note?: string }
export type Mode = 'walk' | 'transit' | 'car';
export interface PlanInput { destination?: { name: string; lat: number; lon: number }; days: number; mode: Mode; startHour: number; endHour: number; places: Place[] }

/** Average speed including waiting and detours, in km/h, and how much longer than the straight line the real way usually is. */
const SPEED: Record<Mode, number> = { walk: 4.5, transit: 18, car: 35 };
const DETOUR = 1.3;

interface Stop { place: Place; arrive: string; leave: string; travelMinutes: number; located: boolean }
interface DayPlan { day: number; stops: Stop[]; usedMinutes: number }
export interface Itinerary { days: DayPlan[]; leftOut: Place[]; warnings: string[] }

const clock = (min: number): string => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(Math.round(min % 60)).padStart(2, '0')}`;
const has = (p: Place): p is Place & { lat: number; lon: number } => Number.isFinite(p.lat) && Number.isFinite(p.lon);

export const travelMinutes = (a: { lat: number; lon: number }, b: { lat: number; lon: number }, mode: Mode): number => Math.round(((distanceM(a, b) / 1000) * DETOUR / SPEED[mode]) * 60);

/** Places with a position, in a chain that always goes to the nearest one not yet visited (starting from the one nearest the destination, or the first). */
function chain(places: Array<Place & { lat: number; lon: number }>, start?: { lat: number; lon: number }): Array<Place & { lat: number; lon: number }> {
  const left = places.slice();
  const out: typeof left = [];
  let at = start ?? (left[0] ? { lat: left[0].lat, lon: left[0].lon } : undefined);
  while (left.length && at) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (distanceM(at, left[i]) < distanceM(at, left[best])) best = i;
    const [next] = left.splice(best, 1);
    out.push(next); at = next;
  }
  return out;
}

export function planTrip(trip: PlanInput): Itinerary {
  const budget = Math.max(60, (trip.endHour - trip.startHour) * 60);
  const located = chain(trip.places.filter(has), trip.destination);
  const loose = trip.places.filter((p) => !has(p));
  const order = [...located, ...loose];
  const days: DayPlan[] = Array.from({ length: Math.max(1, trip.days) }, (_v, i) => ({ day: i + 1, stops: [], usedMinutes: 0 }));
  const leftOut: Place[] = [];
  // Aim for an even spread, but never past the day's hours.
  const perDay = Math.ceil(order.length / days.length);
  let d = 0;
  let prev: (Place & { lat: number; lon: number }) | null = null;
  for (const place of order) {
    // A visit longer than a whole day can never fit: leave it out without using up the days the next places need.
    if (place.minutes > budget) { leftOut.push(place); continue; }
    let travel = prev && has(place) ? travelMinutes(prev, place, trip.mode) : 0;
    while (d < days.length && (days[d].usedMinutes + travel + place.minutes > budget || (days[d].stops.length >= perDay && d < days.length - 1))) { d++; prev = null; travel = 0; }
    if (d >= days.length) { leftOut.push(place); continue; }
    const day = days[d];
    const arrive = trip.startHour * 60 + day.usedMinutes + travel;
    day.stops.push({ place, arrive: clock(arrive), leave: clock(arrive + place.minutes), travelMinutes: travel, located: has(place) });
    day.usedMinutes += travel + place.minutes;
    prev = has(place) ? place : null;
  }
  const warnings: string[] = [];
  if (leftOut.length) warnings.push(`${leftOut.length} place${leftOut.length === 1 ? '' : 's'} did not fit in ${trip.days} day${trip.days === 1 ? '' : 's'} of ${Math.round(budget / 60)} hours. Add a day or shorten a visit.`);
  if (loose.length) warnings.push(`${loose.length} place${loose.length === 1 ? ' has' : 's have'} no position, so ${loose.length === 1 ? 'it is' : 'they are'} placed in the order you gave and travel time is not counted.`);
  warnings.push('Travel times use the straight-line distance plus about 30% for the way there. Check real routes before you go.');
  return { days: days.filter((x) => x.stops.length), leftOut, warnings };
}

const ACTIVITY_ITEMS: Record<string, string[]> = {
  beach: ['Swimwear', 'Sunscreen', 'Beach towel', 'Sandals'],
  hiking: ['Walking boots', 'Daypack', 'Water bottle', 'First-aid kit', 'Rain jacket'],
  ski: ['Thermal layers', 'Gloves', 'Goggles', 'Lip balm with sun protection'],
  business: ['Formal outfit', 'Laptop and charger', 'Business cards'],
  city: ['Comfortable walking shoes', 'Day bag', 'Portable battery'],
  camping: ['Tent', 'Sleeping bag', 'Headlamp', 'Stove and fuel', 'Matches or lighter'],
};
export const ACTIVITIES = Object.keys(ACTIVITY_ITEMS);

/** What to pack: always the basics, clothes for the number of days (washing assumed after a week), season items from the month (northern hemisphere), and each activity's things. */
export function packingList(o: { days: number; month?: number; activities: string[] }): string[] {
  const clothes = Math.min(o.days, 7);
  const list = ['Passport or ID', 'Phone and charger', 'Wallet and cards', 'Medication you take', 'Toothbrush and toiletries', `${clothes + 1} pairs of underwear`, `${clothes} tops`, `${Math.ceil(clothes / 2)} bottoms`, `${Math.min(clothes + 1, 8)} pairs of socks`];
  if (o.days > 7) list.push('Laundry bag and detergent');
  if (o.month !== undefined) {
    if ([12, 1, 2].includes(o.month)) list.push('Warm coat', 'Hat and gloves');
    else if ([6, 7, 8].includes(o.month)) list.push('Sun hat', 'Sunglasses', 'Sunscreen');
    else list.push('Light jacket', 'Compact umbrella');
  }
  for (const a of o.activities) list.push(...(ACTIVITY_ITEMS[a] ?? []));
  return [...new Set(list)];
}

/** Lines of "Name | minutes" from the model's suggestions: names only, 20 to 240 minutes (1.5 hours when missing). */
export function parseSuggestions(answer: string): Array<{ name: string; minutes: number }> {
  const out: Array<{ name: string; minutes: number }> = [];
  for (const raw of answer.replace(/<think>[\s\S]*?<\/think>/g, '').split('\n')) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();
    const m = /^([^|:]{2,60})(?:[|:]\s*(\d{1,3})\s*(?:min|minutes|m)?)?/.exec(line);
    if (!m || /^(here|sure|these|note)\b/i.test(m[1])) continue;
    const name = m[1].replace(/\*\*/g, '').trim();
    if (name && !out.some((x) => x.name.toLowerCase() === name.toLowerCase())) out.push({ name, minutes: Math.min(240, Math.max(20, Number(m[2]) || 90)) });
  }
  return out.slice(0, 12);
}
