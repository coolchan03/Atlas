/* eslint-disable max-lines, max-params, complexity -- the holiday table and query builder stay together. */
/**
 * Perpetual holiday database. Calculated holidays (Easter and its dependent days, nth-weekday holidays,
 * Thanksgiving family, bank holidays, Administrative Professionals Day and more) are computed exactly for
 * any Gregorian year. Regional and approximate dates are labelled, and approximate lunar dates are listed
 * only for the years in the small verified table below instead of being guessed.
 */
import {
  addDays, dayNumber, daysInMonth, isoFromDate, parseIsoDate, requireIsoDate, toIso,
  weekdayIso, weekdayName, weekdayOf, type CalendarDate,
} from './gregorian';

export type HolidayRegion = 'global' | 'US' | 'UK' | 'CA' | 'AU' | 'IN' | 'CN' | 'JP' | 'KR' | 'MX' | 'BR' | 'DE' | 'FR' | 'ES' | 'IT';
export type HolidayCategory = 'public' | 'religious' | 'observance' | 'fun' | 'marketing' | 'retail' | 'season';

export interface HolidayOccurrence {
  id: string;
  name: string;
  date: string;
  weekday: string;
  region: HolidayRegion;
  category: HolidayCategory;
  aliases?: string[];
  approximate?: boolean;
  observed?: boolean;
  note?: string;
}

export interface HolidayQueryOptions {
  /** 'all' or a region code such as 'US', 'UK', 'CA'. A region query also includes global days. */
  region?: string;
  category?: string;
  /** Free-text match against the name and aliases. */
  query?: string;
  includeApproximate?: boolean;
  /** True to leave out month-long entries (Pride Month and similar). */
  excludeMonthLong?: boolean;
}

export const HOLIDAY_REGIONS: readonly HolidayRegion[] = ['global', 'US', 'UK', 'CA', 'AU', 'IN', 'CN', 'JP', 'KR', 'MX', 'BR', 'DE', 'FR', 'ES', 'IT'];
export const HOLIDAY_CATEGORIES: readonly HolidayCategory[] = ['public', 'religious', 'observance', 'fun', 'marketing', 'retail', 'season'];

type Rule = (year: number) => string | string[] | undefined;

interface HolidayDefinition {
  id: string;
  name: string;
  region: HolidayRegion;
  category: HolidayCategory;
  rule: Rule;
  aliases?: string[];
  approximate?: boolean;
  observed?: boolean;
  note?: string;
}

const fixed = (month: number, day: number): Rule => (year) => toIso(year, month, day);
const nth = (month: number, weekday: number, n: number): Rule => (year) => {
  const first = weekdayIso(toIso(year, month, 1));
  const day = 1 + (((weekday - first) % 7 + 7) % 7) + (n - 1) * 7;
  return day <= daysInMonth(year, month) ? toIso(year, month, day) : undefined;
};
const last = (month: number, weekday: number): Rule => (year) => {
  const lastDay = daysInMonth(year, month);
  const back = ((weekdayIso(toIso(year, month, lastDay)) - weekday) % 7 + 7) % 7;
  return toIso(year, month, lastDay - back);
};
const easterRule = (offset: number): Rule => (year) => addDays(easterSunday(year), offset);
const monthLong = (month: number): Rule => (year) => toIso(year, month, 1);

/** Gregorian Easter Sunday (anonymous Gregorian computus). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toIso(year, month, day);
}

/**
 * Converts a Julian calendar date to the Gregorian calendar with Julian Day Numbers. The gap grows by
 * three days every 400 years (for example 12 days in 1900, 13 in 2000, 14 in 2100), so a fixed shift
 * fails at century boundaries and far from the present. Works for any year from 1 to 9999.
 */
function julianToGregorian(year: number, month: number, day: number): string {
  // Julian calendar date to Julian Day Number.
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  const jdn = day + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  // Julian Day Number to Gregorian calendar date.
  const g = jdn + 32044;
  const b = Math.floor((4 * g + 3) / 146097);
  const c = g - Math.floor(146097 * b / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor(1461 * d / 4);
  const mp = Math.floor((5 * e + 2) / 153);
  const gDay = e - Math.floor((153 * mp + 2) / 5) + 1;
  const gMonth = mp + 3 - 12 * Math.floor(mp / 10);
  const gYear = 100 * b + d - 4800 + Math.floor(mp / 10);
  return toIso(gYear, gMonth, gDay);
}

/**
 * Orthodox (Julian computus) Easter converted to the Gregorian calendar. The Easter date is computed on
 * the Julian calendar (Meeus Julian computus), then converted with the true year-dependent calendar gap.
 */
export function orthodoxEaster(year: number): string {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  return julianToGregorian(year, month, day);
}

/** Wednesday of the last full week of April (US and Canada Administrative Professionals Day / Secretary's Day). */
export function administrativeProfessionalsDay(year: number): string {
  const lastDay = daysInMonth(year, 4);
  const lastIso = toIso(year, 4, lastDay);
  let day = lastDay - ((weekdayIso(lastIso) - 3) % 7 + 7) % 7;
  // A full Sunday-to-Saturday week must end inside April, so the following Sunday also must be in April.
  if (day + 4 > lastDay) day -= 7;
  return toIso(year, 4, day);
}

/** The verified Western Lunar New Year (Chinese New Year) dates. Outside this range no date is guessed. */
const LUNAR_NEW_YEAR: Record<number, string> = {
  2020: '2020-01-25', 2021: '2021-02-12', 2022: '2022-02-01', 2023: '2023-01-22',
  2024: '2024-02-10', 2025: '2025-01-29', 2026: '2026-02-17', 2027: '2027-02-06',
  2028: '2028-01-26', 2029: '2029-02-13', 2030: '2030-02-03', 2031: '2031-01-23',
  2032: '2032-02-11', 2033: '2033-01-31', 2034: '2034-02-19', 2035: '2035-02-08',
};

function observedUs(year: number, month: number, day: number): string | undefined {
  const iso = toIso(year, month, day);
  const weekday = weekdayIso(iso);
  if (weekday === 6) return addDays(iso, -1);
  if (weekday === 0) return addDays(iso, 1);
  return undefined;
}

function nextWeekdayAfter(iso: string, taken: string[] = []): string {
  let next = addDays(iso, 1);
  while (weekdayIso(next) === 0 || weekdayIso(next) === 6 || taken.includes(next)) next = addDays(next, 1);
  return next;
}

function ukNewYearObserved(year: number): string | undefined {
  const actual = toIso(year, 1, 1);
  const weekday = weekdayIso(actual);
  return weekday === 6 || weekday === 0 ? nextWeekdayAfter(actual) : undefined;
}

function christmasDates(year: number): { christmas: string; boxing: string } {
  const christmasActual = toIso(year, 12, 25);
  const boxingActual = toIso(year, 12, 26);
  const christmas = weekdayIso(christmasActual) === 0 || weekdayIso(christmasActual) === 6
    ? nextWeekdayAfter(christmasActual, [boxingActual])
    : christmasActual;
  const boxing = weekdayIso(boxingActual) === 0 || weekdayIso(boxingActual) === 6
    ? nextWeekdayAfter(boxingActual, [christmas])
    : boxingActual;
  return { christmas, boxing };
}

function canadaDayObserved(year: number): string {
  const actual = toIso(year, 7, 1);
  return weekdayIso(actual) === 0 || weekdayIso(actual) === 6 ? nextWeekdayAfter(actual) : actual;
}

function australiaDayObserved(year: number): string {
  const actual = toIso(year, 1, 26);
  return weekdayIso(actual) === 0 || weekdayIso(actual) === 6 ? nextWeekdayAfter(actual) : actual;
}

function thanksgivingUs(year: number): string {
  return nth(11, 4, 4)(year) as string;
}

function electionDayUs(year: number): string | undefined {
  if (year % 2 !== 0) return undefined;
  return addDays(nth(11, 1, 1)(year) as string, 1);
}

function ukMotheringSunday(year: number): string {
  return addDays(easterSunday(year), -21);
}

function japaneseVernalEquinox(year: number): string {
  // Common approximation used for modern years; the exact date is announced by the government each year.
  const day = year <= 1979 ? 21 : year <= 2099 ? Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4)) : 20;
  return toIso(year, 3, day);
}

function japaneseAutumnalEquinox(year: number): string {
  const day = year <= 1979 ? 23 : year <= 2099 ? Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4)) : 23;
  return toIso(year, 9, day);
}

export const HOLIDAY_DEFINITIONS: readonly HolidayDefinition[] = [];
const defs = HOLIDAY_DEFINITIONS as HolidayDefinition[];

function add(region: HolidayRegion, category: HolidayCategory, id: string, name: string, rule: Rule, extra: Partial<HolidayDefinition> = {}): void {
  defs.push({ id, name, region, category, rule, ...extra });
}

// ---------------------------------------------------------------- global and UN days
add('global', 'public', 'new-years-day', "New Year's Day", fixed(1, 1));
add('global', 'public', 'christmas-day', 'Christmas Day', fixed(12, 25));
add('global', 'religious', 'good-friday', 'Good Friday', easterRule(-2));
add('global', 'religious', 'easter-sunday', 'Easter Sunday', (y) => easterSunday(y));
add('global', 'religious', 'easter-monday', 'Easter Monday', easterRule(1));
add('global', 'religious', 'orthodox-easter', 'Orthodox Easter', (y) => orthodoxEaster(y), { note: 'Orthodox churches; date converted from the Julian calendar.' });
add('global', 'religious', 'lunar-new-year', 'Lunar New Year', (y) => LUNAR_NEW_YEAR[y], {
  approximate: true, aliases: ['Chinese New Year', 'Spring Festival'],
  note: 'Date varies by region; listed for 2020-2035 only. Check a local calendar for other years.',
});
add('global', 'observance', 'valentines-day', "Valentine's Day", fixed(2, 14));
add('global', 'fun', 'world-wildlife-day', 'World Wildlife Day', fixed(3, 3));
add('global', 'observance', 'international-womens-day', "International Women's Day", fixed(3, 8), { aliases: ["Women's Day"] });
add('global', 'fun', 'pi-day', 'Pi Day', fixed(3, 14));
add('global', 'observance', 'world-sleep-day', 'World Sleep Day', nth(3, 5, 2), { note: 'Second Friday of March.' });
add('global', 'observance', 'international-day-of-happiness', 'International Day of Happiness', fixed(3, 20));
add('global', 'observance', 'world-water-day', 'World Water Day', fixed(3, 22));
add('global', 'fun', 'april-fools-day', "April Fools' Day", fixed(4, 1));
add('global', 'observance', 'world-health-day', 'World Health Day', fixed(4, 7));
add('global', 'observance', 'earth-day', 'Earth Day', fixed(4, 22), { aliases: ['International Mother Earth Day'] });
add('global', 'observance', 'world-book-day', 'World Book and Copyright Day', fixed(4, 23), { aliases: ['World Book Day'], note: 'UN observance; UK and Ireland often mark World Book Day on the first Thursday of March.' });
add('global', 'fun', 'star-wars-day', 'Star Wars Day', fixed(5, 4), { aliases: ['May the Fourth'] });
add('global', 'observance', 'world-bee-day', 'World Bee Day', fixed(5, 20));
add('global', 'observance', 'international-tea-day', 'International Tea Day', fixed(5, 21));
add('global', 'observance', 'world-environment-day', 'World Environment Day', fixed(6, 5));
add('global', 'observance', 'world-oceans-day', 'World Oceans Day', fixed(6, 8));
add('global', 'observance', 'world-refugee-day', 'World Refugee Day', fixed(6, 20));
add('global', 'observance', 'international-yoga-day', 'International Day of Yoga', fixed(6, 21), { aliases: ['Yoga Day'] });
add('global', 'marketing', 'pride-month', 'Pride Month', monthLong(6), { note: 'Month-long observance.' });
add('global', 'fun', 'world-chocolate-day', 'World Chocolate Day', fixed(7, 7));
add('global', 'fun', 'world-emoji-day', 'World Emoji Day', fixed(7, 17));
add('global', 'observance', 'international-friendship-day', 'International Day of Friendship', fixed(7, 30));
add('global', 'fun', 'international-cat-day', 'International Cat Day', fixed(8, 8));
add('global', 'fun', 'international-dog-day', 'International Dog Day', fixed(8, 26));
add('global', 'observance', 'world-photography-day', 'World Photography Day', fixed(8, 19));
add('global', 'observance', 'international-literacy-day', 'International Literacy Day', fixed(9, 8));
add('global', 'fun', 'talk-like-a-pirate-day', 'Talk Like a Pirate Day', fixed(9, 19));
add('global', 'observance', 'international-day-of-peace', 'International Day of Peace', fixed(9, 21));
add('global', 'fun', 'international-coffee-day', 'International Coffee Day', fixed(10, 1));
add('global', 'observance', 'world-teachers-day', "World Teachers' Day", fixed(10, 5));
add('global', 'observance', 'world-mental-health-day', 'World Mental Health Day', fixed(10, 10));
add('global', 'observance', 'world-food-day', 'World Food Day', fixed(10, 16));
add('global', 'observance', 'united-nations-day', 'United Nations Day', fixed(10, 24));
add('global', 'fun', 'halloween', 'Halloween', fixed(10, 31));
add('global', 'marketing', 'movember', 'Movember', monthLong(11), { note: 'Month-long men\'s health awareness campaign.' });
add('global', 'marketing', 'nanowrimo', 'National Novel Writing Month', monthLong(11), { aliases: ['NaNoWriMo'], note: 'Month-long writing challenge.' });
add('global', 'fun', 'world-kindness-day', 'World Kindness Day', fixed(11, 13));
add('global', 'observance', 'world-aids-day', 'World AIDS Day', fixed(12, 1));
add('global', 'observance', 'day-of-persons-with-disabilities', 'International Day of Persons with Disabilities', fixed(12, 3));
add('global', 'observance', 'human-rights-day', 'Human Rights Day', fixed(12, 10));
add('global', 'retail', 'black-friday', 'Black Friday', (y) => addDays(thanksgivingUs(y), 1), { aliases: ['Black Friday (US retail)'] });
add('global', 'retail', 'small-business-saturday', 'Small Business Saturday', (y) => addDays(thanksgivingUs(y), 2));
add('global', 'retail', 'cyber-monday', 'Cyber Monday', (y) => addDays(thanksgivingUs(y), 4));
add('global', 'retail', 'giving-tuesday', 'Giving Tuesday', (y) => addDays(thanksgivingUs(y), 5));

// ---------------------------------------------------------------- United States
add('US', 'public', 'us-new-year-observed', "New Year's Day (observed)", (y) => {
  const thisYear = observedUs(y, 1, 1);
  const nextYear = observedUs(y + 1, 1, 1);
  const dates = [thisYear, nextYear].filter((d): d is string => !!d && d.startsWith(`${y}-`));
  return dates.length ? dates : undefined;
}, { observed: true });
add('US', 'public', 'us-mlk-day', 'Martin Luther King Jr. Day', nth(1, 1, 3), { aliases: ['MLK Day'], note: 'Third Monday of January.' });
add('US', 'public', 'us-presidents-day', "Washington's Birthday / Presidents' Day", nth(2, 1, 3), { aliases: ['Presidents Day'], note: 'Third Monday of February; state names vary.' });
add('US', 'observance', 'us-groundhog-day', 'Groundhog Day', fixed(2, 2));
add('US', 'public', 'us-memorial-day', 'Memorial Day', last(5, 1), { note: 'Last Monday of May.' });
add('US', 'public', 'us-juneteenth', 'Juneteenth', fixed(6, 19), { aliases: ['Juneteenth National Independence Day'] });
add('US', 'public', 'us-juneteenth-observed', 'Juneteenth (observed)', (y) => observedUs(y, 6, 19), { observed: true });
add('US', 'public', 'us-independence-day', 'Independence Day', fixed(7, 4), { aliases: ['Fourth of July'] });
add('US', 'public', 'us-independence-observed', 'Independence Day (observed)', (y) => observedUs(y, 7, 4), { observed: true });
add('US', 'public', 'us-labor-day', 'Labor Day', nth(9, 1, 1), { note: 'First Monday of September.' });
add('US', 'public', 'us-columbus-day', 'Columbus Day / Indigenous Peoples\' Day', nth(10, 1, 2), { aliases: ['Indigenous Peoples Day'], note: 'Second Monday of October; names and observance vary by state.' });
add('US', 'public', 'us-veterans-day', 'Veterans Day', fixed(11, 11));
add('US', 'public', 'us-veterans-observed', 'Veterans Day (observed)', (y) => observedUs(y, 11, 11), { observed: true });
add('US', 'public', 'us-thanksgiving', 'Thanksgiving Day', (y) => thanksgivingUs(y), { note: 'Fourth Thursday of November.' });
add('US', 'public', 'us-christmas-observed', 'Christmas Day (observed)', (y) => observedUs(y, 12, 25), { observed: true });
add('US', 'observance', 'us-election-day', 'Election Day', electionDayUs, { note: 'Even years; Tuesday after the first Monday of November.' });
add('US', 'observance', 'us-mothers-day', "Mother's Day", nth(5, 0, 2), { note: 'Second Sunday of May.' });
add('US', 'observance', 'us-fathers-day', "Father's Day", nth(6, 0, 3), { note: 'Third Sunday of June.' });
add('US', 'observance', 'us-admin-professionals-day', "Administrative Professionals Day (Secretary's Day)", administrativeProfessionalsDay, {
  aliases: ["Secretary's Day", 'Admin Professionals Day', 'Administrative Assistants Day'],
  note: 'Wednesday of the last full week of April; also observed in Canada.',
});
add('US', 'observance', 'us-employee-appreciation-day', 'Employee Appreciation Day', nth(3, 5, 1), { note: 'First Friday of March.' });
add('US', 'fun', 'us-national-donut-day', 'National Donut Day', nth(6, 5, 1), { aliases: ['National Doughnut Day'], note: 'First Friday of June.' });
add('US', 'observance', 'us-boss-day', "Boss's Day", fixed(10, 16), { aliases: ['National Boss Day'] });
add('US', 'observance', 'us-grandparents-day', 'National Grandparents Day', nth(9, 0, 1), { note: 'First Sunday after Labor Day.' });
add('US', 'observance', 'us-national-voter-registration-day', 'National Voter Registration Day', nth(9, 2, 4), { note: 'Fourth Tuesday of September.' });
add('US', 'fun', 'us-national-pizza-day', 'National Pizza Day', fixed(2, 9));
add('US', 'fun', 'us-national-taco-day', 'National Taco Day', fixed(10, 4));
add('US', 'fun', 'us-national-ice-cream-day', 'National Ice Cream Day', nth(7, 0, 3), { note: 'Third Sunday of July.' });
add('US', 'fun', 'us-national-cookie-day', 'National Cookie Day', fixed(12, 4));
add('US', 'fun', 'us-national-brownie-day', 'National Brownie Day', fixed(12, 8));
add('US', 'fun', 'us-national-pasta-day', 'National Pasta Day', fixed(10, 17));
add('US', 'fun', 'us-national-dessert-day', 'National Dessert Day', fixed(10, 14));
add('US', 'fun', 'us-national-coffee-day', 'National Coffee Day', fixed(9, 29));
add('US', 'fun', 'us-national-pet-day', 'National Pet Day', fixed(4, 11));
add('US', 'fun', 'us-national-best-friends-day', 'National Best Friends Day', fixed(6, 8));
add('US', 'fun', 'us-national-selfie-day', 'National Selfie Day', fixed(6, 21));
add('US', 'fun', 'us-national-sunglasses-day', 'National Sunglasses Day', fixed(6, 27));
add('US', 'fun', 'us-national-smile-day', 'National Smile Day', fixed(5, 31));
add('US', 'fun', 'us-national-siblings-day', 'National Siblings Day', fixed(4, 10));
add('US', 'marketing', 'us-black-history-month', 'Black History Month', monthLong(2), { note: 'Month-long observance in the US and Canada; UK marks it in October.' });
add('US', 'marketing', 'us-womens-history-month', "Women's History Month", monthLong(3));
add('US', 'marketing', 'us-aapi-heritage-month', 'Asian American and Pacific Islander Heritage Month', monthLong(5));
add('US', 'marketing', 'us-mental-health-month', 'Mental Health Awareness Month', monthLong(5));
add('US', 'marketing', 'us-hispanic-heritage-month', 'Hispanic Heritage Month', (y) => toIso(y, 9, 15), { note: 'September 15 to October 15.' });
add('US', 'marketing', 'us-native-american-heritage-month', 'Native American Heritage Month', monthLong(11));
add('US', 'marketing', 'us-small-business-week', 'National Small Business Week', nth(5, 0, 1), { approximate: true, note: 'Usually the first week of May; dates are announced yearly.' });

// ---------------------------------------------------------------- United Kingdom
add('UK', 'public', 'uk-new-year', "New Year's Day", fixed(1, 1));
add('UK', 'public', 'uk-new-year-observed', "New Year's Day (substitute)", ukNewYearObserved, { observed: true });
add('UK', 'public', 'uk-early-may-bank-holiday', 'Early May Bank Holiday', nth(5, 1, 1), { note: 'First Monday of May; moved in some years for VE Day anniversaries.' });
add('UK', 'public', 'uk-spring-bank-holiday', 'Spring Bank Holiday', last(5, 1), { note: 'Last Monday of May; moved in some years for royal jubilees.' });
add('UK', 'public', 'uk-summer-bank-holiday', 'Summer Bank Holiday', last(8, 1), { note: 'Last Monday of August (England, Wales, Northern Ireland; Scotland is the first Monday).' });
add('UK', 'public', 'uk-christmas', 'Christmas Day', (y) => christmasDates(y).christmas);
add('UK', 'public', 'uk-christmas-substitute', 'Christmas Day (substitute)', (y) => {
  const d = christmasDates(y).christmas;
  return d !== toIso(y, 12, 25) ? d : undefined;
}, { observed: true });
add('UK', 'public', 'uk-boxing-day', 'Boxing Day', (y) => christmasDates(y).boxing);
add('UK', 'public', 'uk-boxing-substitute', 'Boxing Day (substitute)', (y) => {
  const d = christmasDates(y).boxing;
  return d !== toIso(y, 12, 26) ? d : undefined;
}, { observed: true });
add('UK', 'observance', 'uk-mothering-sunday', 'Mothering Sunday', ukMotheringSunday, { aliases: ["Mother's Day (UK)"], note: 'Fourth Sunday of Lent, three weeks before Easter.' });
add('UK', 'observance', 'uk-fathers-day', "Father's Day", nth(6, 0, 3), { note: 'Third Sunday of June.' });
add('UK', 'observance', 'uk-admin-professionals-day', "Administrative Professionals Day (Secretary's Day)", administrativeProfessionalsDay, {
  aliases: ["Secretary's Day", 'Admin Professionals Day'], note: 'Many UK workplaces follow the US/Canada date in late April.',
});
add('UK', 'observance', 'uk-black-history-month', 'Black History Month', monthLong(10));

// ---------------------------------------------------------------- Canada
add('CA', 'public', 'ca-new-year', "New Year's Day", fixed(1, 1));
add('CA', 'public', 'ca-family-day', 'Family Day', nth(2, 1, 3), { note: 'Third Monday of February in several provinces; not a nationwide statutory holiday.' });
add('CA', 'public', 'ca-good-friday', 'Good Friday', easterRule(-2));
add('CA', 'public', 'ca-victoria-day', 'Victoria Day', (y) => {
  const may25 = toIso(y, 5, 25);
  let back = ((weekdayIso(may25) - 1) % 7 + 7) % 7;
  if (back === 0) back = 7; // strictly before May 25, never on it
  return addDays(may25, -back);
}, { note: 'Monday strictly preceding May 25.' });
add('CA', 'public', 'ca-canada-day', 'Canada Day', canadaDayObserved);
add('CA', 'public', 'ca-labour-day', 'Labour Day', nth(9, 1, 1));
add('CA', 'public', 'ca-thanksgiving', 'Thanksgiving', nth(10, 1, 2), { note: 'Second Monday of October.' });
add('CA', 'public', 'ca-remembrance-day', 'Remembrance Day', fixed(11, 11));
add('CA', 'public', 'ca-christmas', 'Christmas Day', (y) => christmasDates(y).christmas);
add('CA', 'public', 'ca-christmas-substitute', 'Christmas Day (substitute)', (y) => {
  const d = christmasDates(y).christmas;
  return d !== toIso(y, 12, 25) ? d : undefined;
}, { observed: true });
add('CA', 'public', 'ca-boxing-day', 'Boxing Day', (y) => christmasDates(y).boxing);
add('CA', 'observance', 'ca-mothers-day', "Mother's Day", nth(5, 0, 2));
add('CA', 'observance', 'ca-fathers-day', "Father's Day", nth(6, 0, 3));
add('CA', 'observance', 'ca-admin-professionals-day', "Administrative Professionals Day (Secretary's Day)", administrativeProfessionalsDay, {
  aliases: ["Secretary's Day", 'Admin Professionals Day'],
});
add('CA', 'fun', 'ca-national-donut-day', 'National Donut Day', nth(6, 5, 1));

// ---------------------------------------------------------------- Australia
add('AU', 'public', 'au-new-year', "New Year's Day", fixed(1, 1));
add('AU', 'public', 'au-australia-day', 'Australia Day', australiaDayObserved);
add('AU', 'public', 'au-good-friday', 'Good Friday', easterRule(-2));
add('AU', 'public', 'au-easter-saturday', 'Easter Saturday', easterRule(-1));
add('AU', 'public', 'au-easter-monday', 'Easter Monday', easterRule(1));
add('AU', 'public', 'au-anzac-day', 'ANZAC Day', fixed(4, 25), { note: 'Public holiday in all states; substitution rules vary.' });
add('AU', 'public', 'au-kings-birthday', "King's Birthday", nth(6, 1, 2), { note: 'Second Monday of June in most states; Queensland and Western Australia vary.' });
add('AU', 'public', 'au-labour-day', 'Labour Day (NSW, ACT, SA)', nth(10, 1, 1), { note: 'First Monday of October in NSW, ACT and SA; other states have different dates.' });
add('AU', 'public', 'au-christmas', 'Christmas Day', fixed(12, 25));
add('AU', 'public', 'au-boxing-day', 'Boxing Day', fixed(12, 26));
add('AU', 'observance', 'au-mothers-day', "Mother's Day", nth(5, 0, 2));
add('AU', 'observance', 'au-fathers-day', "Father's Day", nth(9, 0, 1), { note: 'First Sunday of September.' });
add('AU', 'fun', 'au-melbourne-cup', 'Melbourne Cup Day', nth(11, 2, 1), { note: 'First Tuesday of November; public holiday in metropolitan Melbourne, not nationwide.' });

// ---------------------------------------------------------------- India
add('IN', 'public', 'in-republic-day', 'Republic Day', fixed(1, 26));
add('IN', 'public', 'in-good-friday', 'Good Friday', easterRule(-2));
add('IN', 'public', 'in-independence-day', 'Independence Day', fixed(8, 15));
add('IN', 'public', 'in-gandhi-jayanti', 'Gandhi Jayanti', fixed(10, 2));
add('IN', 'public', 'in-christmas', 'Christmas Day', fixed(12, 25));
add('IN', 'observance', 'in-mothers-day', "Mother's Day", nth(5, 0, 2));
add('IN', 'observance', 'in-fathers-day', "Father's Day", nth(6, 0, 3));

// ---------------------------------------------------------------- China, Japan, Korea
add('CN', 'public', 'cn-new-year', "New Year's Day", fixed(1, 1));
add('CN', 'public', 'cn-lunar-new-year', 'Spring Festival / Lunar New Year', (y) => LUNAR_NEW_YEAR[y], { aliases: ['Chinese New Year'], approximate: true, note: 'Public holiday period varies; dates listed for 2020-2035 only.' });
add('CN', 'public', 'cn-labour-day', 'Labour Day', fixed(5, 1));
add('CN', 'public', 'cn-national-day', 'National Day Golden Week', fixed(10, 1), { note: 'Golden Week runs October 1-7 in most years.' });

add('JP', 'public', 'jp-new-year', "New Year's Day", fixed(1, 1));
add('JP', 'public', 'jp-coming-of-age-day', 'Coming of Age Day', nth(1, 1, 2));
add('JP', 'public', 'jp-emperors-birthday', "Emperor's Birthday", fixed(2, 23));
add('JP', 'public', 'jp-vernal-equinox', 'Vernal Equinox Day', japaneseVernalEquinox, { approximate: true, note: 'Official date is announced yearly; formula gives the usual modern date.' });
add('JP', 'public', 'jp-showa-day', 'Showa Day', fixed(4, 29));
add('JP', 'public', 'jp-constitution-day', 'Constitution Memorial Day', fixed(5, 3));
add('JP', 'public', 'jp-greenery-day', 'Greenery Day', fixed(5, 4));
add('JP', 'public', 'jp-childrens-day', "Children's Day", fixed(5, 5));
add('JP', 'public', 'jp-marine-day', 'Marine Day', nth(7, 1, 3));
add('JP', 'public', 'jp-mountain-day', 'Mountain Day', fixed(8, 11), { note: 'Date shifts in some years for the Olympic schedule.' });
add('JP', 'public', 'jp-respect-for-aged-day', 'Respect for the Aged Day', nth(9, 1, 3));
add('JP', 'public', 'jp-autumnal-equinox', 'Autumnal Equinox Day', japaneseAutumnalEquinox, { approximate: true, note: 'Official date is announced yearly; formula gives the usual modern date.' });
add('JP', 'public', 'jp-sports-day', 'Sports Day', nth(10, 1, 2));
add('JP', 'public', 'jp-culture-day', 'Culture Day', fixed(11, 3));
add('JP', 'public', 'jp-labor-thanksgiving-day', 'Labor Thanksgiving Day', fixed(11, 23));
add('JP', 'public', 'jp-christmas', 'Christmas Day', fixed(12, 25), { note: 'Not a national holiday in Japan; widely celebrated commercially.' });

add('KR', 'public', 'kr-new-year', "New Year's Day", fixed(1, 1));
add('KR', 'public', 'kr-independence-movement-day', 'Independence Movement Day', fixed(3, 1));
add('KR', 'public', 'kr-childrens-day', "Children's Day", fixed(5, 5));
add('KR', 'public', 'kr-memorial-day', 'Memorial Day', fixed(6, 6));
add('KR', 'public', 'kr-liberation-day', 'Liberation Day', fixed(8, 15));
add('KR', 'public', 'kr-national-foundation-day', 'National Foundation Day', fixed(10, 3));
add('KR', 'public', 'kr-hangul-day', 'Hangul Day', fixed(10, 9));
add('KR', 'public', 'kr-christmas', 'Christmas Day', fixed(12, 25));

// ---------------------------------------------------------------- Mexico, Brazil
add('MX', 'public', 'mx-new-year', "New Year's Day", fixed(1, 1));
add('MX', 'public', 'mx-constitution-day', 'Constitution Day', nth(2, 1, 1), { note: 'Observed on the first Monday of February; actual date is February 5.' });
add('MX', 'public', 'mx-benito-juarez-day', "Benito Juárez's Birthday", nth(3, 1, 3), { note: 'Observed on the third Monday of March; actual date is March 21.' });
add('MX', 'public', 'mx-good-friday', 'Good Friday', easterRule(-2));
add('MX', 'public', 'mx-labour-day', 'Labour Day', fixed(5, 1));
add('MX', 'public', 'mx-independence-day', 'Independence Day', fixed(9, 16));
add('MX', 'public', 'mx-revolution-day', 'Revolution Day', nth(11, 1, 3), { note: 'Observed on the third Monday of November; actual date is November 20.' });
add('MX', 'public', 'mx-christmas', 'Christmas Day', fixed(12, 25));
add('MX', 'observance', 'mx-mothers-day', "Mother's Day", fixed(5, 10), { note: 'Fixed on May 10 in Mexico.' });
add('MX', 'observance', 'mx-day-of-the-dead', 'Day of the Dead', fixed(11, 2), { aliases: ['Día de los Muertos'] });

add('BR', 'public', 'br-new-year', "New Year's Day", fixed(1, 1));
add('BR', 'public', 'br-carnival-monday', 'Carnival Monday', easterRule(-48), { note: 'Carnival dates are moveable and vary by city.' });
add('BR', 'public', 'br-carnival-tuesday', 'Carnival Tuesday', easterRule(-47), { approximate: true, note: 'Moveable festival; some cities have local holidays.' });
add('BR', 'public', 'br-good-friday', 'Good Friday', easterRule(-2));
add('BR', 'public', 'br-tiradentes-day', 'Tiradentes Day', fixed(4, 21));
add('BR', 'public', 'br-labour-day', 'Labour Day', fixed(5, 1));
add('BR', 'public', 'br-independence-day', 'Independence Day', fixed(9, 7));
add('BR', 'public', 'br-our-lady-of-aparecida', 'Our Lady of Aparecida', fixed(10, 12));
add('BR', 'public', 'br-all-souls-day', 'All Souls\' Day', fixed(11, 2));
add('BR', 'public', 'br-republic-proclamation-day', 'Republic Proclamation Day', fixed(11, 15));
add('BR', 'public', 'br-black-consciousness-day', 'Black Consciousness Day', fixed(11, 20), { note: 'National holiday; local observance varies.' });
add('BR', 'public', 'br-christmas', 'Christmas Day', fixed(12, 25));
add('BR', 'observance', 'br-mothers-day', "Mother's Day", nth(5, 0, 2), { note: 'Second Sunday of May.' });
add('BR', 'observance', 'br-fathers-day', "Father's Day", nth(8, 0, 2), { note: 'Second Sunday of August in Brazil.' });

// ---------------------------------------------------------------- Germany, France, Spain, Italy
add('DE', 'public', 'de-new-year', "New Year's Day", fixed(1, 1));
add('DE', 'public', 'de-good-friday', 'Good Friday', easterRule(-2));
add('DE', 'public', 'de-easter-monday', 'Easter Monday', easterRule(1));
add('DE', 'public', 'de-labour-day', 'Labour Day', fixed(5, 1));
add('DE', 'public', 'de-ascension', 'Ascension Day', easterRule(39));
add('DE', 'public', 'de-whit-monday', 'Whit Monday', easterRule(50));
add('DE', 'public', 'de-unity-day', 'German Unity Day', fixed(10, 3));
add('DE', 'public', 'de-christmas-day', 'Christmas Day', fixed(12, 25));
add('DE', 'public', 'de-boxing-day', 'Boxing Day', fixed(12, 26), { aliases: ['Second Christmas Day'] });
add('DE', 'fun', 'de-oktoberfest-start', 'Oktoberfest (usual opening)', (y) => {
  const sep1 = toIso(y, 9, 1);
  const satAfter = addDays(sep1, ((6 - weekdayIso(sep1)) % 7 + 7) % 7);
  const thirdSat = addDays(satAfter, 14);
  return thirdSat <= toIso(y, 10, 7) ? thirdSat : addDays(thirdSat, -7);
}, { approximate: true, note: 'Usually starts on the third Saturday of September and runs into early October.' });

add('FR', 'public', 'fr-new-year', "New Year's Day", fixed(1, 1));
add('FR', 'public', 'fr-easter-monday', 'Easter Monday', easterRule(1));
add('FR', 'public', 'fr-labour-day', 'Labour Day', fixed(5, 1));
add('FR', 'public', 'fr-victory-day', 'Victory in Europe Day', fixed(5, 8));
add('FR', 'public', 'fr-ascension', 'Ascension Day', easterRule(39));
add('FR', 'public', 'fr-whit-monday', 'Whit Monday', easterRule(50));
add('FR', 'public', 'fr-bastille-day', 'Bastille Day', fixed(7, 14));
add('FR', 'public', 'fr-assumption', 'Assumption Day', fixed(8, 15));
add('FR', 'public', 'fr-all-saints-day', "All Saints' Day", fixed(11, 1));
add('FR', 'public', 'fr-armistice-day', 'Armistice Day', fixed(11, 11));
add('FR', 'public', 'fr-christmas', 'Christmas Day', fixed(12, 25));

add('ES', 'public', 'es-new-year', "New Year's Day", fixed(1, 1));
add('ES', 'public', 'es-epiphany', 'Epiphany', fixed(1, 6));
add('ES', 'public', 'es-good-friday', 'Good Friday', easterRule(-2));
add('ES', 'public', 'es-labour-day', 'Labour Day', fixed(5, 1));
add('ES', 'public', 'es-assumption', 'Assumption Day', fixed(8, 15));
add('ES', 'public', 'es-national-day', 'National Day of Spain', fixed(10, 12));
add('ES', 'public', 'es-all-saints-day', "All Saints' Day", fixed(11, 1));
add('ES', 'public', 'es-constitution-day', 'Constitution Day', fixed(12, 6));
add('ES', 'public', 'es-immaculate-conception', 'Immaculate Conception', fixed(12, 8));
add('ES', 'public', 'es-christmas', 'Christmas Day', fixed(12, 25));
add('ES', 'fun', 'es-three-kings-parade', 'Three Kings Parade', fixed(1, 5), { note: 'Eve of Epiphany; local parades and regional holidays vary.' });

add('IT', 'public', 'it-new-year', "New Year's Day", fixed(1, 1));
add('IT', 'public', 'it-epiphany', 'Epiphany', fixed(1, 6));
add('IT', 'public', 'it-easter-monday', 'Easter Monday', easterRule(1));
add('IT', 'public', 'it-liberation-day', 'Liberation Day', fixed(4, 25));
add('IT', 'public', 'it-labour-day', 'Labour Day', fixed(5, 1));
add('IT', 'public', 'it-republic-day', 'Republic Day', fixed(6, 2));
add('IT', 'public', 'it-assumption', 'Assumption Day', fixed(8, 15));
add('IT', 'public', 'it-all-saints-day', "All Saints' Day", fixed(11, 1));
add('IT', 'public', 'it-immaculate-conception', 'Immaculate Conception', fixed(12, 8));
add('IT', 'public', 'it-christmas', 'Christmas Day', fixed(12, 25));
add('IT', 'public', 'it-st-stephens-day', "St. Stephen's Day", fixed(12, 26));

// ---------------------------------------------------------------- querying
const REGION_LOOKUP: Record<string, HolidayRegion> = Object.fromEntries(
  HOLIDAY_REGIONS.map((region) => [region.toLowerCase(), region]),
);
const CATEGORY_SET = new Set<string>(HOLIDAY_CATEGORIES);

function regionMatches(actual: HolidayRegion, wanted?: string): boolean {
  const value = String(wanted ?? 'all').trim().toLowerCase();
  if (!value || value === 'all' || value === 'world' || value === 'everywhere') return true;
  const region = REGION_LOOKUP[value] ?? (value.toUpperCase() as HolidayRegion);
  return actual === 'global' || actual === region;
}

function normalizeOptions(options: HolidayQueryOptions = {}): {
  category?: HolidayCategory;
  query: string;
  includeApproximate: boolean;
  excludeMonthLong: boolean;
} {
  const regionText = String(options.region ?? 'all').trim().toLowerCase();
  if (regionText && !['all', 'world', 'everywhere'].includes(regionText) && !HOLIDAY_REGIONS.some((region) => region.toLowerCase() === regionText)) {
    throw new Error(`Unknown region "${String(options.region)}". Use all, global, or one of: ${HOLIDAY_REGIONS.filter((region) => region !== 'global').join(', ')}.`);
  }
  const categoryText = String(options.category ?? '').trim().toLowerCase();
  if (categoryText && categoryText !== 'all' && !CATEGORY_SET.has(categoryText)) {
    throw new Error(`Unknown holiday category "${options.category}". Use public, religious, observance, fun, marketing, retail or season.`);
  }
  return {
    category: categoryText && categoryText !== 'all' ? categoryText as HolidayCategory : undefined,
    query: String(options.query ?? '').trim().toLowerCase(),
    includeApproximate: options.includeApproximate !== false,
    excludeMonthLong: options.excludeMonthLong === true,
  };
}

/** Holidays whose date falls in the given calendar year, sorted by date. */
export function holidaysForYear(year: number, options: HolidayQueryOptions = {}): HolidayOccurrence[] {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) {
    throw new Error('Holiday lookup supports years 1900 to 2200. Use the calendar arithmetic actions for other years.');
  }
  const normalized = normalizeOptions(options);
  const byKey = new Map<string, HolidayOccurrence>();
  // Expand one year either side so observed dates that cross New Year (for example New Year's Day on a Saturday) are found.
  for (const candidateYear of [year - 1, year, year + 1]) {
    for (const holiday of HOLIDAY_DEFINITIONS) {
      if (!regionMatches(holiday.region, options.region)) continue;
      if (normalized.category && holiday.category !== normalized.category) continue;
      if (!normalized.includeApproximate && holiday.approximate) continue;
      if (normalized.excludeMonthLong && holiday.note?.startsWith('Month-long')) continue;
      let produced: string | string[] | undefined;
      try { produced = holiday.rule(candidateYear); } catch { produced = undefined; }
      const dates = (Array.isArray(produced) ? produced : produced ? [produced] : [])
        .filter((date) => parseIsoDate(date) !== null)
        .filter((date) => date.startsWith(`${year}-`));
      for (const date of dates) {
        const haystack = [holiday.name, ...(holiday.aliases ?? [])].join(' ').toLowerCase();
        if (normalized.query && !haystack.includes(normalized.query)) continue;
        const key = `${date}|${holiday.name.toLowerCase()}`;
        if (byKey.has(key)) continue;
        byKey.set(key, {
          id: holiday.id, name: holiday.name, date,
          weekday: weekdayName(date),
          region: holiday.region, category: holiday.category,
          ...(holiday.aliases?.length ? { aliases: holiday.aliases } : {}),
          ...(holiday.approximate ? { approximate: true } : {}),
          ...(holiday.observed ? { observed: true } : {}),
          ...(holiday.note ? { note: holiday.note } : {}),
        });
      }
    }
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/** Holidays in an inclusive date range, sorted by date. */
export function holidaysBetween(startIso: string, endIso: string, options: HolidayQueryOptions = {}): HolidayOccurrence[] {
  const start = requireIsoDate(startIso);
  const end = requireIsoDate(endIso);
  if (dayNumber(start.year, start.month, start.day) > dayNumber(end.year, end.month, end.day)) {
    throw new Error('The start date must be on or before the end date.');
  }
  if (end.year - start.year > 60) throw new Error('Choose a date range of 60 years or fewer.');
  const out: HolidayOccurrence[] = [];
  const seen = new Set<string>();
  for (let year = start.year; year <= end.year; year += 1) {
    for (const holiday of holidaysForYear(year, options)) {
      if (holiday.date < startIso || holiday.date > endIso) continue;
      const key = `${holiday.date}|${holiday.name.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(holiday);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/** Convenience: holidays on one date. */
export function holidaysOn(iso: string, options: HolidayQueryOptions = {}): HolidayOccurrence[] {
  return holidaysBetween(iso, iso, options);
}

/** The next holidays on or after a date. */
export function nextHolidays(fromIso: string, count = 5, options: HolidayQueryOptions = {}): HolidayOccurrence[] {
  const from = requireIsoDate(fromIso);
  const want = Math.max(1, Math.min(50, Math.trunc(Number.isFinite(count) ? count : 5)));
  const out: HolidayOccurrence[] = [];
  for (let offset = 0; offset <= 3 && out.length < want; offset += 1) {
    const year = from.year + offset;
    const candidates = holidaysForYear(year, options)
      .filter((holiday) => holiday.date >= fromIso);
    for (const holiday of candidates) {
      if (out.length >= want) break;
      if (!out.some((item) => item.date === holiday.date && item.name === holiday.name)) out.push(holiday);
    }
  }
  return out.slice(0, want);
}

/** Days from one date to the next holiday on or after it (0 when today is a holiday). */
export function daysUntil(fromIso: string, holidayDate: string): number {
  const from: CalendarDate = requireIsoDate(fromIso);
  const holiday: CalendarDate = requireIsoDate(holidayDate);
  return dayNumber(holiday.year, holiday.month, holiday.day) - dayNumber(from.year, from.month, from.day);
}

export { isoFromDate, weekdayOf };
