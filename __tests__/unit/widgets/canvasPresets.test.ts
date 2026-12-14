import { CANVAS_PRESETS, presetDesign, UV_STOPS } from '../../../src/widgets/canvas/canvasPresets';
import { normalizeCanvas } from '../../../src/widgets/canvas/canvasDesign';
import { renderWith } from '../../../src/widgets/canvas/resolveCanvas';
import { parseWeather } from '../../../src/widgets/canvas/weatherData';
import { tapTarget } from '../../../src/widgets/canvas/canvasTaps';
import { designsToSend } from '../../../src/widgets/canvas/canvasSync';
import { withSaved } from '../../../src/widgets/canvas/canvasLibrary';
import type { FormulaContext } from '../../../src/widgets/canvas/values';

const now = new Date(2027, 5, 21, 13, 30, 0);
function weather() {
  const start = new Date(2027, 5, 21, 0, 0, 0).getTime() / 1000;
  const time = Array.from({ length: 24 }, (_, i) => start + i * 3600);
  const uv = time.map((_, i) => (i < 7 || i > 19 ? 0 : Math.round(11.5 * Math.sin(((i - 7) / 12) * Math.PI) * 10) / 10));
  return parseWeather({
    current: { temperature_2m: 25, apparent_temperature: 27, relative_humidity_2m: 40, weather_code: 1, wind_speed_10m: 10, uv_index: 6 },
    hourly: { time, temperature_2m: time.map(() => 20), uv_index: uv, weather_code: time.map(() => 0) },
    daily: { time: [start], uv_index_max: [11.5], temperature_2m_max: [25], temperature_2m_min: [15], weather_code: [1], sunrise: [start + 5 * 3600], sunset: [start + 21 * 3600] },
  }, { f: false, mph: false });
}
const ctx = (open: string): FormulaContext => ({
  now, battery: { level: 50, charging: false }, storage: { freeGb: 1, totalGb: 2 }, sources: {},
  globals: { open }, data: { weather: weather() ?? undefined },
});
const byName = (r: ReturnType<typeof renderWith>) => Object.fromEntries(r.layers.map((l) => [l.name, l as unknown as Record<string, unknown>]));

describe('starter widgets', () => {
  it('are clean designs with taps the widget can do', () => {
    for (const p of CANVAS_PRESETS) {
      expect(normalizeCanvas({ ...(p.design as object), id: 'x' }).issues).toEqual([]);
      const d = presetDesign(p, 1);
      expect(d.id).toBe(`${p.id}-1`);
      expect(tapTarget(d.tap ?? '')).toBe(d.tap);
    }
  });

  it('UV: a sun colored by the level now, and on tap UV now, the max, its time and a pill per hour from 7 AM to 7 PM', () => {
    const d = presetDesign(CANVAS_PRESETS[0]);
    const r = byName(renderWith(d, ctx('0')));
    expect(r.Sun.color).toBe('#EF4444');
    expect(r['UV now and max'].text).toBe('UV Now: 6   Max Today: 11.5');
    expect(r['Time of max'].text).toBe('Highest at 1:00 PM');
    // The tap flips the widget's own switch on the phone, so which half shows is left to the phone.
    expect(r.Sun.vis).toContain('gv("open") = 0');
    expect(r.Hours.vis).toContain('gv("open") = 1');
    const pills = (r.Hours.children as Array<Record<string, unknown>>).map((p) => ({ x: p.x, y: p.y, h: p.h, color: (p.fill as { color: string }).color }));
    expect(pills).toHaveLength(13);
    // 7 AM has no UV: a thin grey dash. 8 AM is 3.0: yellow. 1 PM is 11.5: purple, as tall as the area allows. 7 PM is 0 again.
    expect(pills[0]).toEqual({ x: 31, y: 164, h: 4, color: '#64748B' });
    expect(pills[1]).toEqual({ x: 58, y: 150, h: 18, color: '#FACC15' });
    expect(pills[6]).toEqual({ x: 193, y: 104, h: 64, color: '#A855F7' });
    expect(pills[12]).toEqual({ x: 355, y: 164, h: 4, color: '#64748B' });
    expect(UV_STOPS.map((s) => s.at)).toEqual([0, 0.5, 3, 6, 11]);
  });

  it('playlists shuffle the two YouTube Music lists, and the news plays the latest', () => {
    expect(presetDesign(CANVAS_PRESETS[1]).tap).toContain('list=PLJuUPaDFJKsvetvZRLxopu_fVI7DiJHxG');
    expect(presetDesign(CANVAS_PRESETS[3]).tap).toContain('list=PL9jg-lJdphCCEUhSPpns7HF4118lf3K3A');
    expect(presetDesign(CANVAS_PRESETS[2]).tap).toBe('atlas://app/news');
  });
});

describe('several designs on the phone', () => {
  it('sends each saved design once and the one being edited last', () => {
    const a = presetDesign(CANVAS_PRESETS[0], 1);
    const b = presetDesign(CANVAS_PRESETS[1], 2);
    const edited = { ...a, name: 'Edited' };
    expect(designsToSend(edited, [a, b, b]).map((d) => d.name)).toEqual(['Playlist one', 'Edited']);
  });
  it('gives a saved design its own id when another saved one has it', () => {
    const a = presetDesign(CANVAS_PRESETS[0], 1);
    const once = withSaved([], { name: 'One', design: a }, 10);
    if (typeof once === 'string') throw new Error(once);
    const twice = withSaved(once, { name: 'Two', design: a }, 20);
    if (typeof twice === 'string') throw new Error(twice);
    expect(new Set(twice.map((s) => s.design.id)).size).toBe(2);
    const again = withSaved(twice, { name: 'One', design: twice[1].design }, 30);
    if (typeof again === 'string') throw new Error(again);
    expect(again.find((s) => s.name === 'One')?.design.id).toBe(a.id);
  });
});

describe('series count', () => {
  const countOf = (count: unknown): string => {
    const d = normalizeCanvas({ id: 's', layers: [{ kind: 'series', count, item: { kind: 'text', text: '$sx(index)$' } }] }).design;
    return (d.layers[0] as { count: string }).count;
  };
  it('takes a number, a number written as text, or a formula', () => {
    expect(countOf(13)).toBe('13');
    expect(countOf('13')).toBe('13');
    expect(countOf(99)).toBe('60');
    expect(countOf('$df(d)$')).toBe('$df(d)$');
    expect(countOf('lots')).toBe('7');
  });
});
