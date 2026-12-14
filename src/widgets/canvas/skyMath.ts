/**
 * Sunrise, sunset and the moon, worked out from the date and the place with the usual sunrise equation, so no network is needed.
 * Good to about a minute, which is plenty for a widget.
 */
const DAY_MS = 86_400_000;
const J1970 = 2440587.5;
const J2000 = 2451545;
const rad = (d: number): number => (d * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;

const toJulian = (ms: number): number => ms / DAY_MS + J1970;
const fromJulian = (j: number): number => (j - J1970) * DAY_MS;

/** Sunrise and sunset (epoch ms) on the local day of `date`, or null for each in a polar day or night. */
export function sunTimes(date: Date, lat: number, lon: number): { rise: number | null; set: number | null } {
  const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTime();
  const n = Math.round(toJulian(noon) - J2000 + 0.0008);
  const jStar = n - lon / 360;
  const m = (357.5291 + 0.98560028 * jStar) % 360;
  const c = 1.9148 * Math.sin(rad(m)) + 0.02 * Math.sin(rad(2 * m)) + 0.0003 * Math.sin(rad(3 * m));
  const lambda = (m + c + 180 + 102.9372) % 360;
  const transit = J2000 + jStar + 0.0053 * Math.sin(rad(m)) - 0.0069 * Math.sin(rad(2 * lambda));
  const sinDec = Math.sin(rad(lambda)) * Math.sin(rad(23.4397));
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosW = (Math.sin(rad(-0.833)) - Math.sin(rad(lat)) * sinDec) / (Math.cos(rad(lat)) * cosDec);
  if (cosW > 1 || cosW < -1) return { rise: null, set: null };
  const w = deg(Math.acos(cosW)) / 360;
  return { rise: fromJulian(transit - w), set: fromJulian(transit + w) };
}

const SYNODIC = 29.530588853;
const PHASES: Array<[number, string]> = [
  [1.84566, 'New moon'], [5.53699, 'Waxing crescent'], [9.22831, 'First quarter'], [12.91963, 'Waxing gibbous'],
  [16.61096, 'Full moon'], [20.30228, 'Waning gibbous'], [23.99361, 'Last quarter'], [27.68493, 'Waning crescent'], [SYNODIC + 1, 'New moon'],
];

/** The moon's age in days since new, its phase name and how much of it is lit, in percent. */
export function moon(date: Date): { age: number; phase: string; lit: number } {
  const age = ((((toJulian(date.getTime()) - 2451550.1) / SYNODIC) % 1) + 1) % 1 * SYNODIC;
  const phase = (PHASES.find(([limit]) => age < limit) ?? PHASES[0])[1];
  const lit = Math.round(((1 - Math.cos((2 * Math.PI * age) / SYNODIC)) / 2) * 100);
  return { age: Math.round(age * 10) / 10, phase, lit };
}
