import {
  addDays, daysInMonth, dayOfYear, diffDays, formatLongDate, fromDayNumber, isLeapYear, isoWeek,
  lastWeekday, monthGrid, nthWeekday, parseIsoDate, toIso, weekdayIso, weekdayName, dayNumber,
} from '../../../src/calendar/gregorian';
import {
  administrativeProfessionalsDay, easterSunday, holidaysBetween, holidaysForYear, holidaysOn, nextHolidays,
  orthodoxEaster, daysUntil, HOLIDAY_DEFINITIONS,
} from '../../../src/calendar/holidays';

describe('proleptic Gregorian calendar arithmetic', () => {
  it('handles leap years, month lengths and round-trip dates across centuries', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2100)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(1900, 2)).toBe(28);
    expect(daysInMonth(2100, 4)).toBe(30);
    for (const [y, m, d] of [[1, 1, 1], [1582, 10, 15], [1900, 2, 28], [2000, 2, 29], [2026, 12, 31], [9999, 12, 31]] as const) {
      expect(fromDayNumber(dayNumber(y, m, d))).toEqual({ year: y, month: m, day: d });
      expect(parseIsoDate(toIso(y, m, d))).toEqual({ year: y, month: m, day: d });
    }
    expect(parseIsoDate('2026-02-29')).toBeNull();
    expect(parseIsoDate('2026-13-01')).toBeNull();
    expect(parseIsoDate('26-1-1')).toBeNull();
  });

  it('gives weekdays, adds and subtracts days and differences across month and year ends', () => {
    expect(weekdayIso('2026-01-01')).toBe(4); // Thursday, Sunday = 0
    expect(weekdayName('2026-01-01')).toBe('Thursday');
    expect(weekdayName('2024-02-29', true)).toBe('Thu');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-02-28', 2)).toBe('2024-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2026-01-01', 365)).toBe('2027-01-01');
    expect(diffDays('2026-01-01', '2026-03-01')).toBe(59);
    expect(diffDays('2026-03-01', '2026-01-01')).toBe(-59);
    expect(diffDays('2024-02-28', '2024-03-01')).toBe(2);
    expect(addDays('2000-02-28', 1)).toBe('2000-02-29');
    expect(dayOfYear({ year: 2024, month: 12, day: 31 })).toBe(366);
    expect(formatLongDate('2026-07-04')).toBe('Saturday, July 4, 2026');
  });

  it('computes ISO weeks at year boundaries', () => {
    expect(isoWeek('2026-01-01')).toEqual({ year: 2026, week: 1 });
    expect(isoWeek('2026-12-31')).toEqual({ year: 2026, week: 53 });
    expect(isoWeek('2025-12-29')).toEqual({ year: 2026, week: 1 });
    expect(isoWeek('2024-12-30')).toEqual({ year: 2025, week: 1 });
  });

  it('computes nth and last weekdays and a full month grid for both week starts', () => {
    expect(nthWeekday(2026, 1, 1, 3)).toBe('2026-01-19'); // third Monday (MLK Day)
    expect(lastWeekday(2026, 5, 1)).toBe('2026-05-25'); // last Monday (Memorial Day)
    expect(nthWeekday(2026, 11, 4, 4)).toBe('2026-11-26'); // Thanksgiving
    const sunday = monthGrid(2024, 2, 0, '2024-02-14');
    expect(sunday.weeks).toHaveLength(6);
    expect(sunday.weeks[0][0]).toMatchObject({ date: '2024-01-28', inMonth: false });
    expect(sunday.weeks[0][4]).toMatchObject({ date: '2024-02-01', inMonth: true });
    expect(sunday.weeks.flat().filter((cell) => cell.inMonth)).toHaveLength(29);
    expect(sunday.weeks.flat().find((cell) => cell.isToday)?.date).toBe('2024-02-14');
    expect(sunday.weekdays[0]).toBe('Sun');
    const monday = monthGrid(2024, 2, 1);
    expect(monday.weeks[0][0]).toMatchObject({ date: '2024-01-29', weekday: 1 });
    expect(monday.weekdays[0]).toBe('Mon');
    expect(() => monthGrid(2026, 13)).toThrow(/month/);
    expect(() => monthGrid(0, 1)).toThrow(/year/);
  });
});

describe('calculated holidays', () => {
  it('computes Easter, Orthodox Easter and Administrative Professionals Day exactly', () => {
    expect(easterSunday(2024)).toBe('2024-03-31');
    expect(easterSunday(2025)).toBe('2025-04-20');
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
    expect(easterSunday(2028)).toBe('2028-04-16');
    expect(easterSunday(2038)).toBe('2038-04-25');
    expect(orthodoxEaster(2025)).toBe('2025-04-20');
    expect(orthodoxEaster(2026)).toBe('2026-04-12');
    expect(orthodoxEaster(2024)).toBe('2024-05-05');
    expect(orthodoxEaster(2020)).toBe('2020-04-19');
    expect(orthodoxEaster(2000)).toBe('2000-04-30');
    expect(orthodoxEaster(2001)).toBe('2001-04-15');
    expect(orthodoxEaster(1999)).toBe('1999-04-11');
    expect(administrativeProfessionalsDay(2024)).toBe('2024-04-24');
    expect(administrativeProfessionalsDay(2025)).toBe('2025-04-23');
    expect(administrativeProfessionalsDay(2026)).toBe('2026-04-22');
    expect(administrativeProfessionalsDay(2027)).toBe('2027-04-21');
    expect(administrativeProfessionalsDay(2028)).toBe('2028-04-26');
    expect(weekdayIso(administrativeProfessionalsDay(2028))).toBe(3);
  });

  it('converts Orthodox Easter with the true Julian-to-Gregorian gap across century boundaries', () => {
    // Each date is the Julian-computus Easter converted with the gap for that century (11 days in 1700, 12 in 1800,
    // 13 in 1900, 14 in 2100, 15 in 2200, 16 in 2300 and 2400), not a fixed shift.
    expect(orthodoxEaster(1583)).toBe('1583-04-10');
    expect(orthodoxEaster(1700)).toBe('1700-04-11');
    expect(orthodoxEaster(1799)).toBe('1799-04-28');
    expect(orthodoxEaster(1800)).toBe('1800-04-20');
    expect(orthodoxEaster(1899)).toBe('1899-04-30');
    expect(orthodoxEaster(1900)).toBe('1900-04-22');
    expect(orthodoxEaster(2099)).toBe('2099-04-12');
    expect(orthodoxEaster(2100)).toBe('2100-05-02');
    expect(orthodoxEaster(2199)).toBe('2199-04-21');
    expect(orthodoxEaster(2200)).toBe('2200-04-06');
    expect(orthodoxEaster(2299)).toBe('2299-04-23');
    expect(orthodoxEaster(2300)).toBe('2300-04-15');
    expect(orthodoxEaster(2399)).toBe('2399-05-02');
    expect(orthodoxEaster(2400)).toBe('2400-04-16');
  });

  it('always gives a Sunday in spring for Orthodox Easter from 1583 to 2500', () => {
    // The Gregorian range shifts with the calendar gap (April 4 to May 8 in the 1900s and 2000s, earlier in
    // the 1600s and later from 2100 on), so this checks the weekday and a broad spring window.
    for (let year = 1583; year <= 2500; year += 1) {
      const iso = orthodoxEaster(year);
      expect(parseIsoDate(iso)).not.toBeNull();
      expect(weekdayIso(iso)).toBe(0);
      expect(iso >= `${year}-04-01`).toBe(true);
      expect(iso <= `${year}-05-10`).toBe(true);
    }
  });

  it('finds US federal, popular and retail holidays with observed dates', () => {
    const us2026 = holidaysForYear(2026, { region: 'US' });
    const on = (id: string) => us2026.filter((h) => h.id === id).map((h) => h.date);
    expect(on('us-mlk-day')).toEqual(['2026-01-19']);
    expect(on('us-presidents-day')).toEqual(['2026-02-16']);
    expect(on('us-memorial-day')).toEqual(['2026-05-25']);
    expect(on('us-juneteenth')).toEqual(['2026-06-19']);
    expect(on('us-independence-day')).toEqual(['2026-07-04']);
    expect(on('us-independence-observed')).toEqual(['2026-07-03']); // July 4 is Saturday
    expect(on('us-labor-day')).toEqual(['2026-09-07']);
    expect(on('us-columbus-day')).toEqual(['2026-10-12']);
    expect(on('us-veterans-day')).toEqual(['2026-11-11']);
    expect(on('us-thanksgiving')).toEqual(['2026-11-26']);
    expect(on('us-christmas-observed')).toEqual([]); // weekday in 2026
    expect(on('us-mothers-day')).toEqual(['2026-05-10']);
    expect(on('us-fathers-day')).toEqual(['2026-06-21']);
    expect(on('us-admin-professionals-day')).toEqual(['2026-04-22']);
    expect(on('us-employee-appreciation-day')).toEqual(['2026-03-06']);
    expect(on('us-national-donut-day')).toEqual(['2026-06-05']);
    expect(on('us-boss-day')).toEqual(['2026-10-16']);
    expect(us2026.find((h) => h.name === "Administrative Professionals Day (Secretary's Day)")?.aliases).toContain("Secretary's Day");

    const black = (year: number, id: string) => holidaysForYear(year, { region: 'global' }).find((h) => h.id === id)?.date;
    expect(black(2026, 'black-friday')).toBe('2026-11-27');
    expect(black(2026, 'small-business-saturday')).toBe('2026-11-28');
    expect(black(2026, 'cyber-monday')).toBe('2026-11-30');
    expect(black(2026, 'giving-tuesday')).toBe('2026-12-01');
    expect(black(2024, 'black-friday')).toBe('2024-11-29'); // Thanksgiving Nov 28

    expect(holidaysForYear(2021, { region: 'US', category: 'public', query: 'New Year' }).map((h) => h.date)).toContain('2021-12-31');
    expect(holidaysForYear(2027, { region: 'US', category: 'public', query: 'Christmas' }).map((h) => h.date)).toContain('2027-12-24');
    expect(holidaysForYear(2022, { region: 'US', category: 'observance', query: 'Election Day' }).map((h) => h.date)).toEqual(['2022-11-08']);
    expect(holidaysForYear(2025, { region: 'US', query: 'Election Day' })).toEqual([]);
  });

  it('covers major global holidays and regions with exact dates', () => {
    const dateOf = (year: number, id: string, region = 'all') => holidaysForYear(year, { region }).find((h) => h.id === id)?.date;
    expect(dateOf(2026, 'easter-sunday')).toBe('2026-04-05');
    expect(dateOf(2026, 'good-friday')).toBe('2026-04-03');
    expect(dateOf(2026, 'easter-monday')).toBe('2026-04-06');
    expect(dateOf(2026, 'orthodox-easter')).toBe('2026-04-12');
    expect(dateOf(2026, 'lunar-new-year')).toBe('2026-02-17');
    expect(dateOf(2026, 'lunar-new-year', 'US')).toBe('2026-02-17');
    expect(dateOf(2036, 'lunar-new-year')).toBeUndefined();
    expect(dateOf(2026, 'pi-day')).toBe('2026-03-14');
    expect(dateOf(2026, 'earth-day')).toBe('2026-04-22');
    expect(dateOf(2026, 'valentines-day')).toBe('2026-02-14');
    expect(dateOf(2026, 'halloween')).toBe('2026-10-31');
    expect(dateOf(2026, 'world-mental-health-day')).toBe('2026-10-10');
    expect(dateOf(2026, 'international-womens-day')).toBe('2026-03-08');
    expect(dateOf(2026, 'pride-month')).toBe('2026-06-01');

    expect(dateOf(2026, 'uk-early-may-bank-holiday', 'UK')).toBe('2026-05-04');
    expect(dateOf(2026, 'uk-spring-bank-holiday', 'UK')).toBe('2026-05-25');
    expect(dateOf(2026, 'uk-summer-bank-holiday', 'UK')).toBe('2026-08-31');
    expect(dateOf(2026, 'uk-mothering-sunday', 'UK')).toBe('2026-03-15');
    expect(dateOf(2026, 'uk-fathers-day', 'UK')).toBe('2026-06-21');
    const uk2026 = holidaysForYear(2026, { region: 'UK' });
    expect(uk2026.filter((h) => h.date === '2026-01-01').some((h) => h.id === 'uk-new-year-observed')).toBe(false);
    expect(uk2026.filter((h) => h.date === '2026-01-01')).toHaveLength(1);
    expect(uk2026.find((h) => h.id === 'uk-mothering-sunday')?.weekday).toBe('Sunday');
    // A weekday New Year's Day has no substitute day.
    expect(holidaysForYear(2025, { region: 'UK' }).some((h) => h.id === 'uk-new-year-observed')).toBe(false);
    expect(holidaysForYear(2027, { region: 'UK' }).some((h) => h.id === 'uk-new-year-observed')).toBe(false);
    // When Jan 1 falls on a weekend, the substitute is the next weekday.
    expect(holidaysForYear(2028, { region: 'UK' }).find((h) => h.id === 'uk-new-year-observed')?.date).toBe('2028-01-03');
    expect(uk2026.some((h) => h.name === 'Good Friday')).toBe(true); // global days are included in a region query

    expect(dateOf(2026, 'ca-victoria-day', 'CA')).toBe('2026-05-18');
    expect(dateOf(2025, 'ca-victoria-day', 'CA')).toBe('2025-05-19');
    expect(dateOf(2024, 'ca-victoria-day', 'CA')).toBe('2024-05-20');
    expect(dateOf(2026, 'ca-thanksgiving', 'CA')).toBe('2026-10-12');
    expect(dateOf(2026, 'ca-canada-day', 'CA')).toBe('2026-07-01');
    expect(dateOf(2026, 'ca-admin-professionals-day', 'CA')).toBe('2026-04-22');

    expect(dateOf(2026, 'au-australia-day', 'AU')).toBe('2026-01-26');
    expect(dateOf(2026, 'au-kings-birthday', 'AU')).toBe('2026-06-08');
    expect(dateOf(2026, 'au-melbourne-cup', 'AU')).toBe('2026-11-03');
    expect(dateOf(2026, 'au-mothers-day', 'AU')).toBe('2026-05-10');
    expect(dateOf(2026, 'au-fathers-day', 'AU')).toBe('2026-09-06');

    expect(dateOf(2026, 'in-republic-day', 'IN')).toBe('2026-01-26');
    expect(dateOf(2026, 'in-independence-day', 'IN')).toBe('2026-08-15');
    expect(holidaysForYear(2026, { region: 'IN' }).some((h) => h.id === 'in-diwali')).toBe(false); // no guessed lunar date

    expect(dateOf(2026, 'jp-coming-of-age-day', 'JP')).toBe('2026-01-12');
    expect(dateOf(2026, 'jp-vernal-equinox', 'JP')).toBe('2026-03-20');
    expect(dateOf(2026, 'jp-autumnal-equinox', 'JP')).toBe('2026-09-23');
    expect(dateOf(2026, 'jp-sports-day', 'JP')).toBe('2026-10-12');
    expect(dateOf(2026, 'kr-hangul-day', 'KR')).toBe('2026-10-09');

    expect(dateOf(2026, 'mx-constitution-day', 'MX')).toBe('2026-02-02');
    expect(dateOf(2026, 'mx-benito-juarez-day', 'MX')).toBe('2026-03-16');
    expect(dateOf(2026, 'mx-revolution-day', 'MX')).toBe('2026-11-16');
    expect(dateOf(2026, 'mx-mothers-day', 'MX')).toBe('2026-05-10');
    expect(dateOf(2026, 'br-carnival-tuesday', 'BR')).toBe('2026-02-17');
    expect(dateOf(2026, 'br-fathers-day', 'BR')).toBe('2026-08-09');

    expect(dateOf(2026, 'de-ascension', 'DE')).toBe('2026-05-14');
    expect(dateOf(2026, 'de-whit-monday', 'DE')).toBe('2026-05-25');
    expect(dateOf(2026, 'fr-bastille-day', 'FR')).toBe('2026-07-14');
    expect(dateOf(2026, 'es-constitution-day', 'ES')).toBe('2026-12-06');
    expect(dateOf(2026, 'it-republic-day', 'IT')).toBe('2026-06-02');
  });

  it('queries by range, date, category, text, region and upcoming order', () => {
    expect(HOLIDAY_DEFINITIONS.length).toBeGreaterThan(150);
    expect(holidaysOn('2026-04-22').map((h) => h.id)).toEqual(expect.arrayContaining(['earth-day', 'us-admin-professionals-day']));
    const april = holidaysBetween('2026-04-01', '2026-04-30', { region: 'US' });
    expect(april.every((h) => h.date >= '2026-04-01' && h.date <= '2026-04-30')).toBe(true);
    expect(april.find((h) => h.id === 'us-admin-professionals-day')?.name).toMatch(/Secretary/);
    expect(holidaysForYear(2026, { region: 'US', query: 'secretary' }).map((h) => h.date)).toEqual(['2026-04-22']);
    expect(holidaysForYear(2026, { region: 'US', category: 'fun', query: 'donut' }).map((h) => h.name)).toEqual(['National Donut Day']);
    expect(holidaysForYear(2026, { region: 'US', includeApproximate: false }).some((h) => h.approximate)).toBe(false);
    expect(holidaysForYear(2026, { region: 'JP' }).some((h) => h.region === 'global')).toBe(true);
    expect(holidaysForYear(2026, { region: 'US' }).some((h) => h.region === 'JP')).toBe(false);
    expect(() => holidaysForYear(2026, { region: 'Atlantis' })).toThrow(/Unknown region/);
    expect(() => holidaysForYear(2026, { category: 'party' })).toThrow(/Unknown holiday category/);
    expect(() => holidaysForYear(1800)).toThrow(/1900/);
    expect(() => holidaysBetween('2026-05-01', '2026-04-01')).toThrow(/start/);

    const next = nextHolidays('2026-12-20', 3, { region: 'US' });
    expect(next[0]).toMatchObject({ date: '2026-12-25', name: 'Christmas Day' });
    expect(next[1]).toMatchObject({ date: '2027-01-01' });
    expect(daysUntil('2026-12-20', '2026-12-25')).toBe(5);
    expect(daysUntil('2026-12-25', '2026-12-25')).toBe(0);
    expect(holidaysForYear(2026, { excludeMonthLong: true }).some((h) => h.name === 'Pride Month')).toBe(false);
  });
});
