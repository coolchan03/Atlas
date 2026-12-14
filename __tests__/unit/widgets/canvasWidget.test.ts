import { normalizeCanvas, DEFAULT_CANVAS, tapTarget, imagePath, color, newLayer, MAX_LAYERS } from '../../../src/widgets/canvas/canvasDesign';
import { evaluate, expandText, fillLive, liveUse, tokenize } from '../../../src/widgets/canvas/formula';
import { formatDate } from '../../../src/widgets/canvas/dateFormat';
import { renderWith, iconGlyph, designTexts } from '../../../src/widgets/canvas/resolveCanvas';
import { sourcesNamed } from '../../../src/widgets/canvas/canvasSources';
import { describeRender } from '../../../src/widgets/canvas/canvasTool';
import type { FormulaContext } from '../../../src/widgets/canvas/values';

const now = new Date(2027, 0, 5, 9, 7, 3); // Tuesday 5 January 2027, 09:07:03
const ctx: FormulaContext = {
  now,
  battery: { level: 82, charging: true },
  storage: { freeGb: 12.34, totalGb: 64 },
  sources: { nextUp: ['Dentist 10:00', 'Gym 18:00'], peopleDue: { blocked: 'allow people in the widget settings' } },
};
const shown = (text: string): string => fillLive(expandText(text, ctx).text, ctx);

describe('date patterns', () => {
  it('formats the Java pattern letters', () => {
    expect(formatDate(now, 'HH:mm:ss')).toBe('09:07:03');
    expect(formatDate(now, 'h:mm a')).toBe('9:07 AM');
    expect(formatDate(now, 'yyyy-MM-dd')).toBe('2027-01-05');
    expect(formatDate(now, "d/M/yy 'at' H")).toBe('5/1/27 at 9');
    expect(formatDate(now, 'D')).toBe('5');
  });
});

describe('formulas', () => {
  it('keeps plain text and $$ as written', () => {
    expect(shown('Cost: $$5')).toBe('Cost: $5');
    expect(shown('no formula')).toBe('no formula');
  });
  it('does sums with precedence and comparisons', () => {
    expect(evaluate('1 + 2 * 3', ctx)).toBe(7);
    expect(evaluate('(1 + 2) * 3', ctx)).toBe(9);
    expect(evaluate('10 % 4 - -1', ctx)).toBe(3);
    expect(evaluate('if(2 > 1 & 3 >= 3, "yes", "no")', ctx)).toBe('yes');
    expect(evaluate('round(10 / 3, 2)', ctx)).toBe(3.33);
  });
  it('leaves the time and the battery for the phone, with a value now for the preview', () => {
    const out = expandText('$df(HH:mm)$ $bi(level)$%', ctx).text;
    expect(out).toContain('\u0001x:df("HH:mm")\u0002');
    expect(liveUse(out)).toMatchObject({ clock: true, battery: true, media: false });
    expect(fillLive(out, ctx)).toBe('09:07 82%');
  });
  it('reads a date pattern with spaces as one argument', () => {
    expect(shown('$df(EEE d MMM)$')).toBe(formatDate(now, 'EEE d MMM'));
    expect(shown('$df("EEE, d MMM")$')).toBe(formatDate(now, 'EEE, d MMM'));
  });
  it('uses the battery now in sums and conditions', () => {
    expect(shown('$bi(level) / 2$')).toBe('41');
    expect(shown('$if(bi(level) > 50, "ok", "low")$')).toBe('ok');
    expect(shown('$bi(charging)$')).toBe('Charging');
  });
  it('changes the case of live parts when the phone draws them', () => {
    const out = expandText('$up(df(EEE))$', ctx).text;
    expect(out).toContain('\u0001x:up(df("EEE"))\u0002');
    expect(fillLive(out, ctx)).toBe(formatDate(now, 'EEE').toUpperCase());
    expect(shown('$cap("hello world")$')).toBe('Hello World');
  });
  it('reads data sources and says when one is blocked', () => {
    expect(shown('$src(nextUp, 2)$')).toBe('Gym 18:00');
    expect(shown('$cnt(nextUp)$ tasks')).toBe('2 tasks');
    expect(shown('$src(nextUp)$')).toBe('Dentist 10:00\nGym 18:00');
    expect(shown('$src(peopleDue, 1)$')).toBe('Blocked: allow people in the widget settings');
  });
  it('storage, countdowns and text helpers', () => {
    expect(shown('$sd(free)$ GB of $sd(total)$')).toBe('12.3 GB of 64');
    expect(shown('$sd(used)$%')).toBe('81%');
    expect(shown('$days("2027-01-15")$ days')).toBe('10 days');
    expect(shown('$cut("abcdefgh", 4)$')).toBe('abc…');
    expect(shown('$"Battery " + bi(level)$')).toBe('Battery 82');
  });
  it('shows [error] for a bad formula and says why, without throwing', () => {
    const r = expandText('A $nope(1)$ B $1 +$ C $1/0$', ctx);
    expect(r.text).toBe('A [error] B [error] C [error]');
    expect(r.errors).toHaveLength(3);
    expect(r.errors[0]).toContain('no function named nope');
  });
  it('never runs code: only the listed functions exist', () => {
    expect(() => evaluate('constructor("x")', ctx)).toThrow(/no function/);
    expect(() => evaluate('src(constructor)', ctx)).toThrow(/no data source/);
    expect(() => tokenize('a; b')).toThrow(/not understood/);
  });
});

describe('design checks', () => {
  it('cleans colors, taps and picture paths', () => {
    expect(color('#abc', '#000000')).toBe('#AABBCC');
    expect(color('red', '#000000')).toBe('#000000');
    expect(tapTarget('atlas://app/schedule')).toBe('atlas://app/schedule');
    expect(tapTarget('https://example.com/x')).toBe('https://example.com/x');
    expect(tapTarget('javascript:alert(1)')).toBeUndefined();
    expect(tapTarget('intent://evil')).toBeUndefined();
    expect(imagePath('file:///sdcard/Pictures/a.png')).toBe('/sdcard/Pictures/a.png');
    expect(imagePath('/data/../etc/passwd')).toBe('');
    expect(imagePath('relative.png')).toBe('');
  });
  it('clamps values, drops unknown layers and says so', () => {
    const { design, issues } = normalizeCanvas({ width: 5000, layers: [
      { kind: 'text', text: 'Hi', size: 900, opacity: 3, align: 'middle' },
      { kind: 'video' },
      { kind: 'shape', fill: { gradient: { colors: ['#000000', '#FFFFFF'], angle: 45 } }, radius: -4 },
    ] });
    expect(design.width).toBe(1000);
    expect(design.layers).toHaveLength(2);
    const text = design.layers[0];
    expect(text.kind === 'text' && [text.size, text.opacity, text.align]).toEqual([300, 1, 'left']);
    const shape = design.layers[1];
    expect(shape.kind === 'shape' && shape.fill.gradient?.colors).toEqual(['#000000', '#FFFFFF']);
    expect(shape.kind === 'shape' && shape.radius).toBe(0);
    expect(issues.join(' ')).toContain('unknown kind');
  });
  it('keeps at most the layer limit', () => {
    const layers = Array.from({ length: MAX_LAYERS + 5 }, () => ({ kind: 'shape' }));
    const { design, issues } = normalizeCanvas({ layers });
    expect(design.layers).toHaveLength(MAX_LAYERS);
    expect(issues.join(' ')).toContain(`first ${MAX_LAYERS}`);
  });
  it('the starting design and new layers are already clean', () => {
    expect(normalizeCanvas(DEFAULT_CANVAS).design).toEqual(DEFAULT_CANVAS);
    for (const kind of ['shape', 'text', 'icon', 'image', 'progress'] as const) expect(newLayer(kind, DEFAULT_CANVAS, 0).kind).toBe(kind);
  });
});

describe('drawing a design', () => {
  it('turns icons into glyphs and leaves out hidden layers', () => {
    expect(iconGlyph('feather', 'sun')).toEqual(expect.any(Number));
    expect(iconGlyph('feather', 'no-such-icon')).toBeNull();
    const { design } = normalizeCanvas({ layers: [
      { kind: 'icon', icon: 'sun', name: 'Sun' },
      { kind: 'icon', icon: 'nope', name: 'Bad' },
      { kind: 'text', text: 'secret', hidden: true },
      { kind: 'progress', value: '$bi(level)$', name: 'Ring' },
    ] });
    const render = renderWith(design, ctx);
    expect(render.layers.map((l) => l.k)).toEqual(['icon', 'progress']);
    expect(render.errors.join(' ')).toContain('no feather icon named nope');
    expect(render.live).toMatchObject({ clock: false, battery: true });
    expect(describeRender(render, ctx)).toContain('Ring: 82 of 100');
  });
  it('reads only the sources its formulas name', () => {
    expect(sourcesNamed(designTexts(DEFAULT_CANVAS))).toEqual(['nextUp']);
    expect(sourcesNamed(['$src("weather", 2)$ $cnt(recentChats)$'])).toEqual(['weather', 'recentChats']);
  });
});
