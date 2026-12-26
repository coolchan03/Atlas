/** Each build hides the screens it cannot run, from one explicit registry. Android hides only the database browser, since SQL is a Windows tool. */
import {
  currentTarget, featureAvailability, isScreenShown, shownOnly, supportLevel,
} from '../../../src/platform/featureSupport';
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
  it('keeps the compass on the web, where phones report orientation, and shows Voice lab on Windows for Voicebox', () => {
    expect(isScreenShown('Compass', 'web')).toBe(true);
    expect(isScreenShown('VoiceLab', 'web')).toBe(false);
    expect(isScreenShown('VoiceLab', 'windows')).toBe(true);
    expect(supportLevel('VoiceLab', 'windows')).toBe('partial');
    expect(isScreenShown('VoiceLab', 'android')).toBe(true);
    expect(supportLevel('VoiceLab', 'android')).toBe('full');
  });
  it('shows Android Agent Mode only on Android', () => {
    expect(isScreenShown('AndroidAgentMode', 'android')).toBe(true);
    expect(isScreenShown('AndroidAgentMode', 'web')).toBe(false);
    expect(isScreenShown('AndroidAgentMode', 'windows')).toBe(false);
    expect(supportLevel('AndroidAgentMode', 'android')).toBe('full');
  });
  it('shows Telegram only on Windows and keeps Game Sheets discoverable by intent', () => {
    expect(isScreenShown('Telegram', 'windows')).toBe(true);
    expect(isScreenShown('Telegram', 'android')).toBe(false);
    expect(isScreenShown('Telegram', 'web')).toBe(false);
    for (const target of ['android', 'web', 'windows'] as const) expect(isScreenShown('GameSheets', target)).toBe(true);
  });
  it('splits in-app widget design from Android home-screen widgets', () => {
    expect(isScreenShown('CanvasWidget', 'windows')).toBe(false);
    expect(isScreenShown('CanvasWidget', 'web')).toBe(false);
    expect(isScreenShown('WidgetDesigner', 'windows')).toBe(false);
    expect(isScreenShown('CanvasWidget', 'android')).toBe(true);
    expect(isScreenShown('WidgetDesigner', 'android')).toBe(false);
    expect(isScreenShown('WidgetStudio', 'android')).toBe(true);
    expect(isScreenShown('WidgetStudio', 'web')).toBe(true);
    expect(isScreenShown('WidgetStudio', 'windows')).toBe(true);
    expect(featureAvailability('WidgetStudio', 'web').status).toBe('available');
    expect(featureAvailability('WidgetStudio', 'web').notes.map((entry) => entry.operation)).toEqual(['home-widgets']);
  });
  it('offers only automatic (GPU when available) and CPU on Windows, and no separate Vulkan anywhere', () => {
    expect(backendsForTarget('windows', 'web').map((backend) => backend.id)).toEqual(['auto', 'cpu']);
    expect(backendsForTarget('android', 'android').map((backend) => backend.id)).not.toContain('vulkan');
    expect(backendsForTarget('android', 'android').map((backend) => backend.id)).not.toContain('cuda');
  });
  it('fails closed for screens that are not declared in the manifest', () => {
    expect(supportLevel('Chat', 'web')).toBe('full');
    expect(supportLevel('NotADeclaredScreen', 'android')).toBe('none');
    expect(isScreenShown('NotADeclaredScreen', 'windows')).toBe(false);
    expect(isScreenShown('NotADeclaredScreen', 'web')).toBe(false);
    const info = featureAvailability('NotADeclaredScreen', 'windows');
    expect(info.declared).toBe(false);
    expect(info.status).toBe('unavailable');
    expect(info.reason).toMatch(/not declared in the capability registry/);
    expect(info.action).toMatch(/screenManifest/);
    expect(shownOnly([{ to: 'Chat' }, { to: 'Pedometer' }, { to: 'NotADeclaredScreen' }, { to: undefined }], (x) => x.to, 'windows'))
      .toEqual([{ to: 'Chat' }, { to: undefined }]);
  });
  it('reports needs-setup details for partially available screens and details for hidden ones', () => {
    const trail = featureAvailability('Trail', 'web');
    expect(trail.level).toBe('partial');
    expect(trail.status).toBe('needs-setup');
    expect(trail.available).toBe(true);
    expect(trail.missing.map((entry) => entry.operation).sort()).toEqual(['background-tasks', 'location', 'motion-sensors']);
    expect(trail.reason.length).toBeGreaterThan(10);
    expect(trail.action.length).toBeGreaterThan(5);
    const database = featureAvailability('Database', 'android');
    expect(database.level).toBe('none');
    expect(database.status).toBe('unavailable');
    expect(database.missing.map((entry) => entry.operation)).toEqual(['database']);
    expect(database.reason).toMatch(/database browser needs the Windows app/);
    const recorder = featureAvailability('Recorder', 'android');
    expect(recorder.status).toBe('needs-setup');
    expect(recorder.missing.map((entry) => entry.operation)).toContain('speech-to-text');
  });
  it('keeps reachable screens that only have an optional unavailable feature, and lists it as a note', () => {
    const localApi = featureAvailability('LocalApi', 'android');
    expect(localApi.level).toBe('full');
    expect(localApi.available).toBe(true);
    expect(localApi.notes.map((entry) => entry.operation)).toEqual(['desktop-local-api']);
    expect(featureAvailability('LocalApi', 'windows').notes).toEqual([]);
    const translator = featureAvailability('Translator', 'web');
    expect(translator.level).toBe('full');
    expect(translator.notes.map((entry) => entry.operation).sort()).toEqual(['camera', 'speech-to-text']);
  });
  it('the search palette lists every declared screen on Android and hides undeclared routes', () => {
    expect(listDestinations().some((d) => d.route === 'Pedometer')).toBe(true);
    expect(listDestinations('web').some((d) => d.route === 'Browser')).toBe(false);
  });
});
