/** Unit conversion by table: every unit in a family is a factor of one base unit. Temperature is handled separately because it is not a factor. */

interface Family { base: string; units: Record<string, number> }
const FAMILIES: Record<string, Family> = {
  length: { base: 'm', units: { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 } },
  mass: { base: 'g', units: { mg: 0.001, g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237, t: 1_000_000 } },
  volume: { base: 'l', units: { ml: 0.001, l: 1, gal: 3.785411784, qt: 0.946352946, pt: 0.473176473, cup: 0.2365882365, floz: 0.0295735295625, tbsp: 0.01478676478125, tsp: 0.00492892159375 } },
  area: { base: 'm2', units: { m2: 1, km2: 1_000_000, ft2: 0.09290304, in2: 0.00064516, acre: 4046.8564224, ha: 10_000 } },
  speed: { base: 'm/s', units: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, knot: 1852 / 3600 } },
  time: { base: 's', units: { s: 1, min: 60, h: 3600, day: 86_400, week: 604_800 } },
  data: { base: 'b', units: { b: 1, kb: 1000, mb: 1e6, gb: 1e9, tb: 1e12, kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3 } },
};
const ALIASES: Record<string, string> = {
  millimeter: 'mm', millimeters: 'mm', centimeter: 'cm', centimeters: 'cm', meter: 'm', meters: 'm', metre: 'm', metres: 'm', kilometer: 'km', kilometers: 'km', kilometre: 'km', kilometres: 'km',
  inch: 'in', inches: 'in', foot: 'ft', feet: 'ft', yard: 'yd', yards: 'yd', mile: 'mi', miles: 'mi', milligram: 'mg', gram: 'g', grams: 'g', kilogram: 'kg', kilograms: 'kg', kilo: 'kg', ounce: 'oz', ounces: 'oz', pound: 'lb', pounds: 'lb', lbs: 'lb', tonne: 't',
  milliliter: 'ml', milliliters: 'ml', liter: 'l', liters: 'l', litre: 'l', litres: 'l', gallon: 'gal', gallons: 'gal', quart: 'qt', pint: 'pt', cups: 'cup', 'fl oz': 'floz', tablespoon: 'tbsp', teaspoon: 'tsp',
  'sq m': 'm2', 'sq ft': 'ft2', hectare: 'ha', acres: 'acre', kph: 'km/h', kmh: 'km/h', knots: 'knot', second: 's', seconds: 's', sec: 's', minute: 'min', minutes: 'min', hour: 'h', hours: 'h', hr: 'h', days: 'day', weeks: 'week',
  byte: 'b', bytes: 'b', kilobyte: 'kb', megabyte: 'mb', gigabyte: 'gb', terabyte: 'tb',
  celsius: 'c', centigrade: 'c', fahrenheit: 'f', kelvin: 'k', '°c': 'c', '°f': 'f',
};
const TEMPS = new Set(['c', 'f', 'k']);

const canon = (unit: string): string => { const u = unit.trim().toLowerCase(); return ALIASES[u] ?? u; };
const familyOf = (u: string): string | undefined => Object.keys(FAMILIES).find((f) => u in FAMILIES[f].units);

const toKelvin = (v: number, u: string): number => (u === 'c' ? v + 273.15 : u === 'f' ? ((v - 32) * 5) / 9 + 273.15 : v);
const fromKelvin = (k: number, u: string): number => (u === 'c' ? k - 273.15 : u === 'f' ? ((k - 273.15) * 9) / 5 + 32 : k);

/** `value` converted from one unit to another. Throws a message naming the units it knows when one is unknown or the two do not measure the same thing. */
export function convert(args: { value: number; from: string; to: string }): number {
  const [from, to] = [canon(args.from), canon(args.to)];
  if (TEMPS.has(from) && TEMPS.has(to)) return fromKelvin(toKelvin(args.value, from), to);
  const [ff, tf] = [familyOf(from), familyOf(to)];
  if (!ff) throw new Error(`Unknown unit "${args.from}". Known: ${knownUnits()}`);
  if (!tf) throw new Error(`Unknown unit "${args.to}". Known: ${knownUnits()}`);
  if (ff !== tf) throw new Error(`Cannot convert ${ff} (${args.from}) to ${tf} (${args.to}).`);
  return (args.value * FAMILIES[ff].units[from]) / FAMILIES[ff].units[to];
}

const knownUnits = (): string => `${Object.entries(FAMILIES).map(([f, v]) => `${f}: ${Object.keys(v.units).join(', ')}`).join('; ')}; temperature: c, f, k`;
