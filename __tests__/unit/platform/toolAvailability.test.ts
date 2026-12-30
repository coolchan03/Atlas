/**
 * Tool availability comes from the same capability registry as screens (audit F22): the model tool list, the
 * schema sent to the model, the Tools library and the execution boundary all drop tools this build cannot run.
 */
import { Platform } from 'react-native';
import { AVAILABLE_TOOLS, getToolsAsOpenAISchema } from '../../../src/services/tools/registry';
import { toolOfferedHere } from '../../../src/services/tools/shellTool';
import { toolsForConversation } from '../../../src/services/tools/chatTools';
import { executeToolCall } from '../../../src/services/tools/handlers';
import {
  TOOL_REQUIREMENTS, platformToolIds, toolAvailableOnTarget, toolOperations, toolUnavailableReason, unavailableToolIds,
} from '../../../src/platform/toolAvailability';
import type { BuildTarget } from '../../../src/platform/capabilities';
import { APP_UTILITIES, utilityUnavailable } from '../../../src/toolsLibrary/appUtilities';
import { buildCapabilities, unavailableToolsFor } from '../../../src/workcenter/capabilities';

type Host = { atlasHost?: unknown; document?: unknown };

/** Runs a check with the app reporting the given build target, then restores the globals. */
function withTarget<T>(target: BuildTarget, run: () => T): T {
  const g = globalThis as Host;
  const host = g.atlasHost;
  const doc = g.document;
  const prev = Object.getOwnPropertyDescriptor(Platform, 'OS');
  delete g.atlasHost;
  delete g.document;
  if (target === 'windows') g.atlasHost = { shell: { run: async () => ({}) }, db: { query: async () => ({}) }, ext: async () => ({}) };
  if (target === 'web') Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  try { return run(); } finally {
    if (host === undefined) delete g.atlasHost; else g.atlasHost = host;
    if (doc === undefined) delete g.document; else g.document = doc;
    if (prev) Object.defineProperty(Platform, 'OS', prev);
    else Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  }
}

const tool = (id: string) => AVAILABLE_TOOLS.find((entry) => entry.id === id)!;

describe('tool capability registry', () => {
  it('covers every tool that declares a platform flag, so flags and the registry cannot drift apart', () => {
    for (const entry of AVAILABLE_TOOLS) {
      const ops = toolOperations(entry.id);
      if (entry.windowsOnly) expect(ops.length).toBeGreaterThan(0);
      if (entry.needsWebView) expect(ops).toContain('browser-webview');
      if (entry.deviceCalendar) expect(ops).toContain('device-calendar');
    }
    for (const id of platformToolIds()) expect(AVAILABLE_TOOLS.some((entry) => entry.id === id)).toBe(true);
  });

  it('answers per target from the capability registry', () => {
    expect(toolOperations('run_shell')).toEqual(['shell']);
    expect(toolAvailableOnTarget('run_shell', 'windows')).toBe(true);
    expect(toolAvailableOnTarget('run_shell', 'android')).toBe(false);
    expect(toolAvailableOnTarget('run_shell', 'web')).toBe(false);
    expect(toolAvailableOnTarget('browse_open', 'web')).toBe(false);
    expect(toolAvailableOnTarget('browse_open', 'android')).toBe(true);
    expect(toolAvailableOnTarget('query_database', 'windows')).toBe(true);
    expect(toolAvailableOnTarget('calendar_events', 'android')).toBe(true);
    expect(toolAvailableOnTarget('calendar_events', 'windows')).toBe(false);
    expect(toolAvailableOnTarget('web_search', 'web')).toBe(true);
    expect(toolAvailableOnTarget('calculator', 'android')).toBe(true);
    expect(unavailableToolIds('web')).toEqual(expect.arrayContaining(['browse_open', 'run_shell', 'query_database', 'calendar_events']));
    expect(unavailableToolIds('android')).toContain('run_shell');
    expect(unavailableToolIds('android')).not.toContain('browse_open');
    expect(unavailableToolIds('windows')).toEqual(expect.arrayContaining(['calendar_events', 'edit_calendar_event']));
    expect(unavailableToolIds('windows')).not.toContain('run_shell');
  });

  it('explains why a tool cannot run on a build', () => {
    expect(toolUnavailableReason('calculator', 'web')).toBeUndefined();
    expect(toolUnavailableReason('run_shell', 'android')).toMatch(/cannot run the run_shell tool.*PowerShell commands need the Windows app/);
    expect(toolUnavailableReason('browse_open', 'web')).toMatch(/no in-app browser/);
    expect(toolUnavailableReason('calendar_events', 'windows')).toMatch(/Windows has no phone calendar/);
    expect(TOOL_REQUIREMENTS.browse_open.operations).toEqual(['browser-webview']);
    // Optional live facts block with a plain reason when supplied, and stay unchecked when omitted.
    expect(toolUnavailableReason('web_search', 'android', { network: false })).toMatch(/device is offline/);
    expect(toolUnavailableReason('run_shell', 'windows', { checkHost: true, hosts: { 'desktop-shell': false } })).toMatch(/host bridge is not connected/);
    expect(toolUnavailableReason('calendar_events', 'android', { permissions: { 'device-calendar': false } })).toMatch(/device-calendar permission/);
    expect(toolUnavailableReason('write_file', 'android', { storage: { workspace: false } })).toMatch(/workspace storage/);
    expect(toolUnavailableReason('web_search', 'android')).toBeUndefined();
  });

  it('hides unavailable tools from the schema, the chat tool list and the settings-facing checks', () => {
    withTarget('android', () => {
      expect(toolOfferedHere(tool('run_shell'))).toBe(false);
      expect(toolOfferedHere(tool('browse_open'))).toBe(true);
      expect(toolOfferedHere(tool('calendar_events'))).toBe(true);
      expect(getToolsAsOpenAISchema(['run_shell', 'browse_open', 'calendar_events']).map((schema) => schema.function.name).sort())
        .toEqual(['browse_open', 'calendar_events']);
      expect(toolsForConversation({ enabledTools: ['run_shell', 'query_database', 'browse_open', 'calculator'] }))
        .toEqual(['browse_open', 'calculator']);
    });
    withTarget('web', () => {
      expect(toolOfferedHere(tool('browse_open'))).toBe(false);
      expect(toolOfferedHere(tool('web_search'))).toBe(true);
      expect(getToolsAsOpenAISchema(['browse_open', 'calendar_events', 'run_shell', 'web_search']).map((schema) => schema.function.name))
        .toEqual(['web_search']);
      expect(toolsForConversation({ enabledTools: ['browse_open', 'run_shell', 'web_search', 'calculator'] }))
        .toEqual(['web_search', 'calculator']);
    });
    withTarget('windows', () => {
      expect(toolOfferedHere(tool('run_shell'))).toBe(true);
      expect(toolOfferedHere(tool('query_database'))).toBe(true);
      expect(toolOfferedHere(tool('browse_open'))).toBe(true);
      expect(toolOfferedHere(tool('calendar_events'))).toBe(false);
      expect(getToolsAsOpenAISchema(['run_shell', 'browse_open', 'calendar_events', 'web_search']).map((schema) => schema.function.name).sort())
        .toEqual(['browse_open', 'run_shell', 'web_search']);
      // A plain chat still applies the coding gate (only the Coder gets run_shell), and the platform filter drops the phone calendar.
      expect(toolsForConversation({ enabledTools: ['run_shell', 'calendar_events', 'browse_open'] }))
        .toEqual(['browse_open']);
      expect(toolsForConversation({ enabledTools: ['query_database', 'email', 'calendar_events'] }))
        .toEqual(['query_database', 'email']);
    });
  });

  it('refuses an unavailable tool at the execution boundary even when a stale list names it', async () => {
    await withTarget('android', async () => {
      const shell = await executeToolCall({ id: 's1', name: 'run_shell', arguments: { command: 'dir' } });
      expect(shell.content).toBe('');
      expect(shell.error).toMatch(/cannot run the run_shell tool/);
      const sum = await executeToolCall({ id: 'c1', name: 'calculator', arguments: { expression: '6 * 7' } });
      expect(sum.error).toBeUndefined();
      expect(sum.content).toContain('42');
    });
    await withTarget('web', async () => {
      const browse = await executeToolCall({ id: 'b1', name: 'browse_open', arguments: { url: 'https://example.com' } });
      expect(browse.content).toBe('');
      expect(browse.error).toMatch(/cannot run the browse_open tool.*no in-app browser/);
    });
    await withTarget('windows', async () => {
      const calendar = await executeToolCall({ id: 'cal1', name: 'calendar_events', arguments: {} });
      expect(calendar.content).toBe('');
      expect(calendar.error).toMatch(/cannot run the calendar_events tool.*no phone calendar/);
    });
  });

  it('blocks a network tool at execution when the live app state is offline', async () => {
    const { useNetworkStatus } = require('../../../src/services/networkStatus');
    useNetworkStatus.setState({ offline: true });
    try {
      await withTarget('android', async () => {
        const result = await executeToolCall({ id: 'offline-1', name: 'web_search', arguments: { query: 'x' } });
        expect(result.content).toBe('');
        expect(result.error).toMatch(/device is offline/);
      });
    } finally {
      useNetworkStatus.setState({ offline: false });
    }
  });

  it('marks Tools library utilities hidden only when this build lacks a required operation', () => {
    withTarget('web', () => {
      const browser = APP_UTILITIES.find((utility) => utility.route === 'Browser')!;
      expect(utilityUnavailable(browser)).toMatch(/no in-app browser/);
      const voice = APP_UTILITIES.find((utility) => utility.route === 'VoiceLab')!;
      expect(utilityUnavailable(voice)).toMatch(/voice measurement lab needs the Android app/);
      const music = APP_UTILITIES.find((utility) => utility.route === 'MusicStudio')!;
      expect(utilityUnavailable(music)).toBeUndefined();
    });
    withTarget('android', () => {
      const telegram = APP_UTILITIES.find((utility) => utility.route === 'Telegram')!;
      expect(utilityUnavailable(telegram)).toMatch(/Telegram bridge runs only in the Windows app/);
      expect(utilityUnavailable({ route: 'Chat', title: 'Chat', description: '', icon: 'message-circle', category: 'system' })).toBeUndefined();
    });
    withTarget('windows', () => {
      const compass = APP_UTILITIES.find((utility) => utility.route === 'Compass')!;
      expect(utilityUnavailable(compass)).toMatch(/no compass/);
      const music = APP_UTILITIES.find((utility) => utility.route === 'MusicStudio')!;
      expect(utilityUnavailable(music)).toBeUndefined();
    });
  });

  it('keeps the capability report on the same registry, with unavailable tools and setup needs', () => {
    const web = buildCapabilities({ target: 'web', toolIds: ['run_shell', 'browse_open', 'web_search'] });
    expect(web.platformOnly).toEqual(expect.arrayContaining(['browse_open', 'run_shell', 'query_database', 'calendar_events']));
    expect(web.unavailableOperations).toEqual(expect.arrayContaining(['shell', 'browser-webview', 'database', 'device-calendar', 'nearby-sync']));
    expect(web.needsSetup.map((entry) => entry.operation)).toEqual(expect.arrayContaining(['speech-to-text', 'ocr-engine', 'camera', 'microphone']));
    expect(web.permissions.read).toContain('web_search');
    expect(web.permissions.read).not.toContain('browse_open');
    expect(unavailableToolsFor('android')).toContain('run_shell');
    expect(unavailableToolsFor('android')).not.toContain('browse_open');
    expect(unavailableToolsFor('windows')).toEqual(expect.arrayContaining(['calendar_events', 'edit_calendar_event']));
    const windows = buildCapabilities({ target: 'windows', toolIds: ['run_shell', 'calendar_events', 'web_search'] });
    expect(windows.permissions.execute).toContain('run_shell');
    expect(windows.permissions.read).toContain('web_search');
    expect(windows.platformOnly).not.toContain('run_shell');
    expect(windows.unavailableOperations).toEqual(expect.arrayContaining(['device-calendar', 'location']));
  });
});
