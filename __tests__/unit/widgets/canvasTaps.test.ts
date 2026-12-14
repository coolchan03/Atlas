import { tapTarget, TAP_HELP, SYSTEM_ACTIONS } from '../../../src/widgets/canvas/canvasTaps';
import { renderWith, designTexts } from '../../../src/widgets/canvas/resolveCanvas';
import { normalizeCanvas } from '../../../src/widgets/canvas/canvasDesign';
import { weatherIcon, sourcesNamed } from '../../../src/widgets/canvas/canvasSources';
import type { FormulaContext } from '../../../src/widgets/canvas/values';
import { fillLive } from '../../../src/widgets/canvas/formula';
import { liveLayer } from '../../../src/widgets/canvas/CanvasPreview';

const ctx: FormulaContext = {
  now: new Date(2027, 0, 5, 19, 7, 3),
  battery: { level: 15, charging: false },
  storage: { freeGb: 12, totalGb: 64 },
  sources: { weather: ['rain', '8°C', '3°C', '80%', '2', 'cloud-rain'] },
};

const design = (layers: unknown[], extra: Record<string, unknown> = {}) =>
  normalizeCanvas({ name: 'Test', width: 400, height: 200, layers, ...extra }).design;

describe('canvas widget taps', () => {
  it('keeps every kind of tap the phone can do', () => {
    expect(tapTarget('refresh')).toBe('refresh');
    expect(tapTarget('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(tapTarget('atlas://app/schedule/')).toBe('atlas://app/schedule');
    expect(tapTarget('ask:  What is   on today? ')).toBe('ask:What is on today?');
    expect(tapTarget('run:Morning news')).toBe('run:Morning news');
    expect(tapTarget('app:com.spotify.music')).toBe('app:com.spotify.music');
    expect(tapTarget('system:torch')).toBe('system:torch');
    expect(tapTarget('system:play_pause')).toBe('system:play_pause');
    expect(tapTarget('intent:android.settings.NFC_SETTINGS')).toBe('intent:android.settings.NFC_SETTINGS');
    expect(tapTarget('tel:+1 555 0100')).toBe('tel:+1 555 0100');
    expect(tapTarget('geo:0,0?q=coffee')).toBe('geo:0,0?q=coffee');
  });
  it('turns down taps it cannot vouch for', () => {
    for (const bad of ['javascript:alert(1)', 'atlas://app/delete', 'atlas://sync?id=1', 'ask:', 'run:  ', 'app:notapackage',
      'system:format_phone', 'intent:android.intent.action.DELETE', 'tel:call-me', 'file:///sdcard/x', 42, null]) {
      expect(tapTarget(bad)).toBeUndefined();
    }
  });
  it('explains every system action', () => {
    const help = TAP_HELP.join('\n');
    for (const a of SYSTEM_ACTIONS) expect(help).toContain(a);
  });
  it('saves taps on layers and on the whole widget', () => {
    const d = design([{ kind: 'text', name: 'Ask', text: 'Ask', tap: 'ask:Plan my day' }], { tap: 'system:torch' });
    expect(d.tap).toBe('system:torch');
    expect(d.layers[0].tap).toBe('ask:Plan my day');
  });
});

describe('formula colors, icons and show-when rules', () => {
  it('works out a color formula now, and leaves one that changes with the battery for the phone', () => {
    const now = renderWith(design([{ kind: 'text', name: 'Hot', text: 'x', color: '$if(3 > 2, "#EF4444", "#34D399")$' }]), ctx);
    expect(now.layers[0]).toMatchObject({ k: 'text', color: '#EF4444' });
    const d = design([{ kind: 'text', name: 'Low', text: 'x', color: '$if(bi(level) < 20, "#EF4444", "#34D399")$' }]);
    const r = renderWith(d, ctx);
    const l = r.layers[0] as { color: string };
    expect(l.color).toContain('\u0001x:');
    expect(fillLive(l.color, ctx)).toBe('#EF4444');
    expect(fillLive(l.color, { ...ctx, battery: { ...ctx.battery, level: 90 } })).toBe('#34D399');
    expect(r.errors).toEqual([]);
  });
  it('falls back to white when a color formula gives no color', () => {
    const r = renderWith(design([{ kind: 'text', name: 'Bad', text: 'x', color: '$"blue"$' }]), ctx);
    expect(r.layers[0]).toMatchObject({ color: '#FFFFFF' });
    expect(r.errors.join(' ')).toContain('#RRGGBB');
  });
  it('shows a layer only when its rule holds', () => {
    const d = design([
      { kind: 'text', name: 'Charge me', text: 'Low battery', visible: '$bi(level) < 20$' },
      { kind: 'text', name: 'Morning', text: 'Good morning', visible: 'df(H) < 12' },
      { kind: 'text', name: 'Always', text: 'Hi' },
    ]);
    const layers = renderWith(d, ctx).layers;
    expect(layers.map((l) => l.name)).toEqual(['Charge me', 'Morning', 'Always']);
    expect(liveLayer(layers[0], ctx)).not.toBeNull();
    expect(liveLayer(layers[1], ctx)).toBeNull();
    expect(liveLayer(layers[0], { ...ctx, battery: { ...ctx.battery, level: 90 } })).toBeNull();
    const hidden = renderWith(design([{ kind: 'text', name: 'Never', text: 'x', visible: '1 > 2' }]), ctx);
    expect(hidden.layers).toEqual([]);
  });
  it('draws the weather icon from the weather source', () => {
    const d = design([{ kind: 'icon', name: 'Sky', icon: '$src(weather, 6)$' }]);
    const r = renderWith(d, ctx);
    expect(r.layers).toHaveLength(1);
    expect(r.errors).toEqual([]);
    expect(sourcesNamed(designTexts(d))).toContain('weather');
  });
  it('maps weather codes to icons', () => {
    expect(weatherIcon(0)).toBe('sun');
    expect(weatherIcon(3)).toBe('cloud');
    expect(weatherIcon(53)).toBe('cloud-drizzle');
    expect(weatherIcon(63)).toBe('cloud-rain');
    expect(weatherIcon(81)).toBe('cloud-rain');
    expect(weatherIcon(73)).toBe('cloud-snow');
    expect(weatherIcon(96)).toBe('cloud-lightning');
  });
  it('keeps emoji in text', () => {
    const r = renderWith(design([{ kind: 'text', name: 'Mood', text: '☀️ $src(weather, 2)$' }]), ctx);
    expect(r.layers[0]).toMatchObject({ text: '☀️ 8°C' });
  });
});
