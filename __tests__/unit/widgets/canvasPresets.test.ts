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

  it('UV: shows the level now, and the day as a chart with the highest and its time when tapped', () => {
    const d = presetDesign(CANVAS_PRESETS[0]);
    const closed = byName(renderWith(d, ctx('0')));
    expect(closed['UV now'].text).toBe('UV 11.5');
    expect(closed['UV now'].color).toBe('#A855F7');
    expect(closed['Max line'].text).toBe('Max 11.5 at 1:00 PM');
    // The tap flips the widget's own switch on the phone, so which half shows is left to the phone.
    expect(closed['UV by hour'].vis).toContain('gv("open") = 1');
    expect(closed['UV now'].vis).toContain('gv("open") = 0');
    const chart = closed['UV by hour'];
    expect(String(chart.values).split(',')).toHaveLength(24);
    expect(chart.hl).toBe('13');
    expect(chart.min).toBe('0');
    expect(closed['Max big'].color).toBe('#A855F7');
    expect(closed['Max time'].text).toBe('at 1:00 PM');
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
