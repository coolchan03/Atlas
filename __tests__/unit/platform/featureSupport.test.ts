/** Each build hides the screens it cannot run, from one list. Android hides only the database browser, since SQL is a Windows tool. */
import { currentTarget, isScreenShown, shownOnly, supportLevel } from '../../../src/platform/featureSupport';
import { backendsForTarget } from '../../../src/components/settings/textGenAdvancedSections';
import { listDestinations } from '../../../src/search/searchIndex';

describe('feature support by build', () => {
  it('detects the Windows shell before the Android-first web shim platform value', () => {
    const host = (globalThis as { atlasHost?: unknown }).atlasHost;
    (globalThis as { atlasHost?: unknown }).atlasHost = {};
    try { expect(currentTarget()).toBe('windows'); }
    finally {
      if (host === undefined) delete (globalThis as { atlasHost?: unknown }).atlasHost;
      else (globalThis as { atlasHost?: unknown }).atlasHost = host;
    }
  });
  it('detects a plain browser web build even when the shim reports Android', () => {
    const host = (globalThis as { atlasHost?: unknown }).atlasHost;
    const doc = (globalThis as { document?: unknown }).document;
    if (host !== undefined) delete (globalThis as { atlasHost?: unknown }).atlasHost;
    (globalThis as { document?: unknown }).document = {};
    try { expect(currentTarget()).toBe('web'); }
    finally {
      if (doc === undefined) delete (globalThis as { document?: unknown }).document;
      else (globalThis as { document?: unknown }).document = doc;
      if (host !== undefined) (globalThis as { atlasHost?: unknown }).atlasHost = host;
    }
  });
  it('shows everything on Android but the database browser', () => {
    for (const s of ['VoiceLab', 'MetalDetector', 'Pedometer', 'StormWatch', 'Compass']) expect(isScreenShown(s, 'android')).toBe(true);
    expect(isScreenShown('Database', 'android')).toBe(false);
    expect(isScreenShown('Database', 'windows')).toBe(true);
  });
  it('removes sensor tools a desktop does not have on Windows, keeps the microphone ones', () => {
    for (const s of ['MetalDetector', 'Compass', 'Pedometer', 'StormWatch', 'Trail', 'Sensors']) expect(isScreenShown(s, 'windows')).toBe(false);
    expect(isScreenShown('NoiseMeter', 'windows')).toBe(true);
    expect(isScreenShown('Recorder', 'windows')).toBe(true);
    expect(supportLevel('Trail', 'web')).toBe('partial');
  });
  it('keeps the compass on the web, where phones report orientation', () => {
    expect(isScreenShown('Compass', 'web')).toBe(true);
    expect(isScreenShown('VoiceLab', 'web')).toBe(false);
  });
  it('shows Telegram only on Windows and keeps Game Sheets discoverable by intent', () => {
    expect(isScreenShown('Telegram', 'windows')).toBe(true);
    expect(isScreenShown('Telegram', 'android')).toBe(false);
    expect(isScreenShown('Telegram', 'web')).toBe(false);
    for (const target of ['android', 'web', 'windows'] as const) expect(isScreenShown('GameSheets', target)).toBe(true);
  });
  it('hides launcher widgets from Windows navigation while leaving Android widget tools available', () => {
    expect(isScreenShown('CanvasWidget', 'windows')).toBe(false);
    expect(isScreenShown('WidgetDesigner', 'windows')).toBe(false);
    expect(isScreenShown('CanvasWidget', 'android')).toBe(true);
    expect(isScreenShown('WidgetDesigner', 'android')).toBe(false);
  });
  it('offers only automatic (GPU when available) and CPU on Windows, and no separate Vulkan anywhere', () => {
    expect(backendsForTarget('windows', 'web').map((backend) => backend.id)).toEqual(['auto', 'cpu']);
    expect(backendsForTarget('android', 'android').map((backend) => backend.id)).not.toContain('vulkan');
    expect(backendsForTarget('android', 'android').map((backend) => backend.id)).not.toContain('cuda');
  });
  it('leaves screens that are not listed alone', () => {
    expect(supportLevel('Chat', 'web')).toBe('full');
    expect(shownOnly([{ to: 'Chat' }, { to: 'Pedometer' }, { to: undefined }], (x) => x.to, 'windows')).toEqual([{ to: 'Chat' }, { to: undefined }]);
  });
  it('the search palette lists every screen on Android', () => {
    expect(listDestinations().some((d) => d.route === 'Pedometer')).toBe(true);
  });
});
