/**
 * The app and the phone must work a formula out the same way. This test keeps a list of formulas with the app's answers in
 * __tests__/fixtures/canvas-formula-parity.json; CanvasFormulaParityTest.kt checks the phone's CanvasFormula.kt against the same file.
 * Run with WRITE_PARITY=1 to write the file again after changing the cases.
 */
import fs from 'fs';
import path from 'path';
import { evaluate, FUNCTION_NAMES } from '../../../src/widgets/canvas/formula';
import type { FormulaContext } from '../../../src/widgets/canvas/values';

const FILE = path.join(__dirname, '../../fixtures/canvas-formula-parity.json');
/** Fixed "now" for the cases, as epoch ms, read by both sides. */
const NOW = new Date(2027, 0, 5, 9, 7, 3).getTime();
/** A reading of the phone for the phone-state functions; CanvasPhone.kt reads the same values from the file. */
const PHONE: NonNullable<FormulaContext['phone']> = {
  sys: { dark: 1, ringer: 'vibrate', bright: 120, alarm: NOW + 90 * 6e4, wpcolor: '#334455' },
  mem: { free: 3.2e9, total: 8e9 },
  net: { wifi: 1, type: 'wifi', ssid: '', wsig: 3, csig: 2, air: 0, bt: 1 },
  media: { title: 'Song', artist: 'Band', album: 'LP', app: 'YouTube Music', state: 'playing', pos: 75, len: 200, color: '#112233' },
  notif: { count: 3, items: [{ app: 'Mail', pkg: 'com.mail', title: 'Hi', text: 'Hello there' }, { app: 'Chat', pkg: 'com.chat', title: 'Sam', text: 'Lunch?' }] },
};
const BATTERY = { level: 40, charging: false, temp: 31.5, volt: 4.1 };
const ctx: FormulaContext = { now: new Date(NOW), battery: BATTERY, storage: { freeGb: 1, totalGb: 2 }, sources: {}, globals: { page: '2', name: 'Jordan', on: '1' }, phone: PHONE };

const CASES = [
  '1 + 2 * 3', '(1 + 2) * 3', '-4 + 1', '10 / 4', '10 % 4', '7 / 3', '0.1 + 0.2', '2 - -3', '"a" + 1', '1 + "2"', '"x" + 2 * 3',
  '"Abc" = "abc"', '"abc" == "ABD"', '"10" > "9"', '"b" > "a"', '3 >= 3', '2 <= 1', '1 != 2', '"Rainy day" ~= "rain"', '"snow" ~= "^s.o"',
  '1 & 0', '1 | 0', '"" | "x"', '"false" & 1', 'if(1 > 2, "a", "b")', 'if(0, "a")', 'if(gv(on), "yes", "no")', 'gv(page) = 2', 'gv(page) + 1', 'gv(missing)',
  'round(3.14159, 2)', 'round(2.5)', 'floor(-1.5)', 'ceil(1.1)', 'abs(-3)', 'sqrt(16)', 'pow(2, 10)', 'min(3, 1, 2)', 'max(3, 1, 2)', 'num("42")', 'fix(3.14159, 3)', 'fix(2)',
  'up("hello world")', 'low("HeLLo")', 'cap("hello big world")', 'len("hello")', 'trim("  hi  ")', 'cut("Hello world", 5)', 'str(3.5)', 'dur(65)', 'dur(3725)',
  'mu(log, 1000)', 'mu(sin, 30)', 'mu(max, 1, 5, 2)', 'tc(rev, "abc")', 'tc(ell, "abcdefghijk", 5)', 'tc(cut, "abcdef", 2, 3)', 'tc(cut, "abcdef", -2)', 'tc(reg, "a1b22c", "[0-9]+", "#")',
  'tc(split, "a,b,c", ",", 1)', 'tc(count, "banana", "a")', 'tc(utf, "263A")', 'tc(len, "four")',
  'ce("#FF0000", alpha, 50)', 'ce("#FF0000", invert)', 'ce("#FFFFFF", contrast)', 'ce("#000000", contrast)', 'ce("#FF0000", mix, 50, "#0000FF")', 'ce("#FF0000", lum, 20)', 'ce("#3366CC", sat, -50)', 'ce("#FF0000", hue, 120)',
  'rgb(255, 128, 0)', 'rgb(0, 0, 0, 50)', 'hsv(120, 100, 100)', 'hsv(200, 50, 80, 25)', 'cm(100, 10, 20, 30)', 'ce("#ABC", alpha, 100)',
  'df(HH:mm)', 'df("yyyy-MM-dd")', 'df(EEE d MMM)', 'df(h:mm a)', 'df(HH:mm, "2027-02-01 18:30")', 'tf("2027-01-06", d)', 'tf("2027-01-05 12:00", h)', 'tf("2027-01-05 09:37", m)',
  'tf("2027-01-07 12:00")', 'tf("2027-01-04", d)', 'tf("2027-01-05 10:12", hm)', 'tf("2027-01-04 09:00")', 'up(df(EEE))', 'df(HH) >= 9 & df(HH) < 12',
  'bi(level)', 'bi(status)', 'bi(plugged)', 'bi(temp)', 'bi(volt)', 'bi(source)', 'bi(nope)', 'bi(level) < 20',
  'si(dark)', 'si(ringer)', 'si(bright)', 'si(wpcolor)', 'si(alarm, HH:mm)', 'si(alarmmin)', 'si(nope)',
  'rm(mfree)', 'rm(mtotal)', 'rm(mused)', 'rm(nope)', 'nc(wifi)', 'nc(type)', 'nc(ssid)', 'nc(wsig)', 'nc(air)', 'nc(bt)', 'nc(nope)',
  'mi(title)', 'mi(artist)', 'mi(app)', 'mi(state)', 'mi(pos)', 'mi(len)', 'mi(pct)', 'mi(postext)', 'mi(lentext)', 'mi(color)', 'mi(nope)',
  'ni(count)', 'ni(count, com.chat)', 'ni(title, 1)', 'ni(text, 0)', 'ni(app, 5)', 'ni(nope)', 'if(mi(state) = playing, mi(artist), "Paused")',
];

const answer = (src: string): string => {
  try { const v = evaluate(src, ctx); return `${typeof v === 'number' ? 'n' : 's'}:${v}`; } catch { return 'error'; }
};

describe('formula parity with the phone', () => {
  it('matches the saved answers, which the phone checks against too', () => {
    const now = CASES.map((src) => ({ src, want: answer(src) }));
    if (process.env.WRITE_PARITY) fs.writeFileSync(FILE, `${JSON.stringify({ now: NOW, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, globals: ctx.globals, battery: BATTERY, phone: PHONE, cases: now }, null, 1)}\n`);
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8')) as { cases: Array<{ src: string; want: string }> };
    expect(saved.cases).toEqual(now);
  });
  it('has every pure and live function on the phone', () => {
    const kotlin = fs.readFileSync(path.join(__dirname, '../../../android/app/src/main/java/ai/offgridmobile/atlasdevice/CanvasFormula.kt'), 'utf8');
    const names = /val NAMES = setOf\(([\s\S]*?)\) \+ PHONE_NAMES/.exec(kotlin)?.[1] ?? '';
    const phone = /val PHONE_NAMES = setOf\(([^)]*)\)/.exec(kotlin)?.[1] ?? '';
    const onPhone = new Set(`${names},${phone}`.split(',').map((s) => s.trim().replace(/"/g, '')).filter(Boolean));
    expect([...FUNCTION_NAMES.pure, ...FUNCTION_NAMES.live].filter((n) => !onPhone.has(n))).toEqual([]);
  });
});
