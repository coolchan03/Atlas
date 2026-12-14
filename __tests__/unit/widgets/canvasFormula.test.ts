import { evaluate, expandText, fillLive, formulaValue, liveUse, dataNeeds, FUNCTION_NAMES } from '../../../src/widgets/canvas/formula';
import { parse, print } from '../../../src/widgets/canvas/formulaAst';
import { parseWeather, weatherToday, weatherDay } from '../../../src/widgets/canvas/weatherData';
import { webValue, jsonPath, feedItem } from '../../../src/widgets/canvas/webData';
import { arcPath, barBoxes, chartRange, chartValues, shapePath, stopColor } from '../../../src/widgets/canvas/canvasGeometry';
import { sunTimes, moon } from '../../../src/widgets/canvas/skyMath';
import type { FormulaContext } from '../../../src/widgets/canvas/values';

const now = new Date(2027, 5, 21, 13, 30, 0);
const base: FormulaContext = {
  now, battery: { level: 40, charging: true }, storage: { freeGb: 10, totalGb: 64 }, sources: {},
  phone: {
    sys: { dark: 1, ringer: 'normal', bright: 128, alarm: 0, wpcolor: '#112233' }, mem: { free: 2e9, total: 8e9 },
    net: { wifi: 1, type: 'wifi', ssid: '', wsig: 3, csig: 2, air: 0, bt: 1 },
    media: { title: 'Song', artist: 'Band', album: 'Record', app: 'com.google.android.apps.youtube.music', state: 'playing', pos: 30000, len: 120000, color: '' },
    notif: { count: 2, items: [{ app: 'Mail', pkg: 'com.mail', title: 'Hi', text: 'There' }] },
  },
  globals: { page: '2', dark: '1' },
};

function hoursJson(): Record<string, unknown> {
  const start = new Date(2027, 5, 21, 0, 0, 0).getTime() / 1000;
  const time = Array.from({ length: 24 }, (_, i) => start + i * 3600);
  const uv = time.map((_, i) => (i < 7 || i > 19 ? 0 : Math.round(10 * Math.sin(((i - 7) / 12) * Math.PI) * 10) / 10));
  return {
    current: { temperature_2m: 25, apparent_temperature: 27, relative_humidity_2m: 40, weather_code: 1, wind_speed_10m: 10, uv_index: 6 },
    hourly: { time, temperature_2m: time.map(() => 20), uv_index: uv, weather_code: time.map(() => 0) },
    daily: { time: [start], temperature_2m_max: [30], temperature_2m_min: [15], weather_code: [1], uv_index_max: [10], sunrise: [start + 6 * 3600], sunset: [start + 20 * 3600] },
  };
}

describe('the formula language', () => {
  it('compares and joins the way widget makers expect', () => {
    expect(evaluate('"Abc" = "abc"', base)).toBe(1);
    expect(evaluate('"10" > "9"', base)).toBe(1);
    expect(evaluate('"Rainy day" ~= "rain"', base)).toBe(1);
    expect(evaluate('1 != 2 | 0', base)).toBe(1);
    expect(evaluate('"a" + 1', base)).toBe('a1');
    expect(evaluate('2 + 3 * 4', base)).toBe(14);
    expect(() => evaluate('1 / 0', base)).toThrow();
    expect(evaluate('if(0, "a", if(1, "b", "c"))', base)).toBe('b');
  });
  it('reads phone state, music, notifications and switches', () => {
    expect(evaluate('si(dark)', base)).toBe(1);
    expect(evaluate('mi(title)', base)).toBe('Song');
    expect(evaluate('mi(pct)', base)).toBe(25);
    expect(evaluate('ni(count)', base)).toBe(2);
    expect(evaluate('nc(type)', base)).toBe('wifi');
    expect(evaluate('gv(page) = 2', base)).toBe(1);
  });
  it('works out fixed parts now and prints live parts for the phone', () => {
    const issues: string[] = [];
    expect(formulaValue('round(10 / 3, 1)', base, issues)).toBe(3.3);
    const live = formulaValue('if(mi(state) = playing, pause, play)', base, issues);
    expect(String(live)).toContain('\u0001x:');
    expect(fillLive(String(live), base)).toBe('pause');
    expect(issues).toEqual([]);
  });
  it('prints a formula that reads back the same', () => {
    for (const src of ['if(bi(level) < 20, "#EF4444", "#34D399")', '-(2 + 3) * 4', 'df("HH:mm") + " " + up(df(EEE))', 'ce("#FF0000", alpha, 50)']) {
      const once = print(parse(src));
      expect(print(parse(once))).toBe(once);
    }
  });
  it('marks which live values a text uses, and which data it needs fetched', () => {
    const t = expandText('$df(HH:mm)$ $mi(title)$ $ni(count)$', base).text;
    expect(liveUse(t)).toMatchObject({ clock: true, media: true, notif: true, battery: false });
    expect(dataNeeds(['$wd(uv, max)$', '$ci(title)$', '$wg("https://example.com/feed", rss, 0)$'])).toMatchObject({ weather: true, calendar: true, urls: ['https://example.com/feed'] });
  });
  it('lists every function by kind, with no name twice', () => {
    const all = [...FUNCTION_NAMES.pure, ...FUNCTION_NAMES.live, ...FUNCTION_NAMES.data, ...FUNCTION_NAMES.series];
    expect(new Set(all).size).toBe(all.length);
  });
  it('edits colors', () => {
    expect(evaluate('ce("#FF0000", alpha, 50)', base)).toBe('#80FF0000');
    expect(evaluate('ce("#FFFFFF", contrast)', base)).toBe('#000000');
    expect(evaluate('rgb(255, 0, 0)', base)).toBe('#FF0000');
  });
});

describe('weather for widgets', () => {
  const w = parseWeather(hoursJson(), { f: false, mph: false });
  it('gives today\'s UV as a list, its highest and when', () => {
    expect(w).not.toBeNull();
    if (!w) return;
    const list = String(weatherToday(w, { now, field: 'uv', what: 'list' })).split(',');
    expect(list).toHaveLength(24);
    expect(weatherToday(w, { now, field: 'uv', what: 'max' })).toBe(10);
    expect(weatherToday(w, { now, field: 'uv', what: 'maxtime' })).toBe('13:00');
    expect(weatherToday(w, { now, field: 'uv', what: 'hour' })).toBe(13);
    expect(weatherDay(w, { field: 'uv' })).toBe(10);
  });
  it('says the weather is not read yet rather than failing', () => {
    expect(String(evaluate('wd(uv, max)', base))).toMatch(/^Blocked|^$|not/i);
  });
});

describe('web values', () => {
  it('reads JSON paths, feed items and page text', () => {
    expect(jsonPath('{"a":{"b":[1,{"c":"x"}]}}', 'a.b.1.c')).toBe('x');
    const feed = '<rss><channel><title>News</title><item><title>First</title><link>https://a.example/1</link></item></channel></rss>';
    expect(feedItem(feed, 0, 'title')).toBe('First');
    expect(feedItem(feed, -1, 'title')).toBe('News');
    expect(webValue('<p>Price: 42 USD</p>', 'text', ['Price: (\\d+)'])).toBe('42');
  });
});

describe('shape and chart geometry', () => {
  it('draws closed outlines for the new shapes', () => {
    const p = { sides: 5, inner: 0.5, start: 0, sweep: 90, cut: 0.5 };
    for (const s of ['triangle', 'polygon', 'star', 'crescent']) expect(shapePath(s, { w: 100, h: 100 }, p)).toMatch(/^M.*Z$/);
    expect(shapePath('rect', { w: 10, h: 10 }, p)).toBe('');
    expect(arcPath({ w: 100, h: 100 }, { start: 0, sweep: 360, width: 10 })).toContain('A');
  });
  it('colors values by stops, the UV way', () => {
    const stops = [{ at: 0, color: 'grey' }, { at: 1, color: 'green' }, { at: 3, color: 'yellow' }, { at: 6, color: 'red' }, { at: 11, color: 'purple' }];
    expect([0, 2, 5, 8, 11].map((v) => stopColor(stops, v, 'x'))).toEqual(['grey', 'green', 'yellow', 'red', 'purple']);
    expect(stopColor(stops, -1, 'x')).toBe('x');
  });
  it('scales bars to the chart', () => {
    const values = chartValues('0, 5, 10, oops');
    expect(values).toEqual([0, 5, 10, 0]);
    const range = chartRange(values, 'auto', 'auto');
    expect(range).toEqual({ lo: 0, hi: 10 });
    const bars = barBoxes(values, { w: 80, h: 100 }, { gap: 0.5, range });
    expect(bars[2]).toEqual({ x: 45, y: 0, w: 10, h: 100 });
    expect(bars[1].h).toBe(50);
  });
});

describe('sun and moon', () => {
  it('finds a sunrise before sunset in summer', () => {
    const t = sunTimes(new Date(2027, 5, 21, 12), 41.9, -87.6);
    expect(t.rise).not.toBeNull();
    expect((t.set ?? 0) - (t.rise ?? 0)).toBeGreaterThan(14 * 3600e3);
    expect(moon(new Date(2027, 5, 21)).lit).toBeGreaterThanOrEqual(0);
  });
});
