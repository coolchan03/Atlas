/**
 * Explicit capability registry (audit F22): every operation has a declared state on Android, the web and Windows;
 * every route is declared; undeclared screens fail closed; screen availability is derived from operations only.
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  BUILD_TARGETS, CAPABILITY_MATRIX, OPERATION_IDS, capabilityFor, capabilityStatus, operationAvailable,
} from '../../../src/platform/capabilities';
import {
  CORE_SCREENS, SCREEN_MANIFEST, declaredScreenNames, featureAvailability, isScreenShown, screenRequirement, supportLevel,
} from '../../../src/platform/featureSupport';
import { listDestinations, listSettings } from '../../../src/search/searchIndex';
import { SETTINGS_CATEGORIES, SETTINGS_PLACES, SETTINGS_SHORTCUTS } from '../../../src/settings/settingsCategories';

const { auditProject } = require('../../../scripts/audit-screen-navigation.cjs');
const ROOT = path.resolve(__dirname, '..', '..', '..');

describe('capability registry', () => {
  it('lists every operation on every target with a status, reason and next step where needed', () => {
    expect(OPERATION_IDS.length).toBeGreaterThan(20);
    for (const operation of OPERATION_IDS) {
      expect(CAPABILITY_MATRIX[operation]).toBeDefined();
      for (const target of BUILD_TARGETS) {
        const entry = CAPABILITY_MATRIX[operation][target];
        expect(['available', 'needs-setup', 'unavailable']).toContain(entry.status);
        expect(typeof entry.reason).toBe('string');
        expect((entry.reason ?? '').length).toBeGreaterThan(8);
        const cap = capabilityFor(operation, target);
        expect(cap.operation).toBe(operation);
        expect(cap.target).toBe(target);
        if (entry.status !== 'available') expect((cap.action ?? '').length).toBeGreaterThan(5);
      }
    }
  });

  it('records the truthful platform facts instead of assuming everything works everywhere', () => {
    const expectStatus = (operation: Parameters<typeof capabilityStatus>[0], android: string, web: string, windows: string) => {
      expect(capabilityStatus(operation, 'android')).toBe(android);
      expect(capabilityStatus(operation, 'web')).toBe(web);
      expect(capabilityStatus(operation, 'windows')).toBe(windows);
    };
    expectStatus('shell', 'unavailable', 'unavailable', 'available');
    expectStatus('database', 'unavailable', 'unavailable', 'available');
    expectStatus('screen-control', 'unavailable', 'unavailable', 'available');
    expectStatus('desktop-local-api', 'unavailable', 'unavailable', 'available');
    expectStatus('telegram-bridge', 'unavailable', 'unavailable', 'available');
    expectStatus('browser-webview', 'available', 'unavailable', 'available');
    expectStatus('device-calendar', 'available', 'unavailable', 'unavailable');
    expectStatus('home-widgets', 'available', 'unavailable', 'unavailable');
    expectStatus('in-app-widgets', 'available', 'available', 'available');
    expectStatus('android-agent-mode', 'available', 'unavailable', 'unavailable');
    expectStatus('voice-clone', 'available', 'unavailable', 'needs-setup');
    expectStatus('offline-emergency', 'available', 'available', 'unavailable');
    expectStatus('camera', 'available', 'needs-setup', 'needs-setup');
    expectStatus('microphone', 'available', 'needs-setup', 'needs-setup');
    expectStatus('speech-to-text', 'needs-setup', 'needs-setup', 'needs-setup');
    expectStatus('ocr-engine', 'needs-setup', 'needs-setup', 'needs-setup');
    expectStatus('nearby-sync', 'available', 'unavailable', 'available');
    expectStatus('widget-designer', 'unavailable', 'unavailable', 'unavailable');
    expect(operationAvailable('shell', 'windows')).toBe(true);
    expect(operationAvailable('shell', 'android')).toBe(false);
  });

  it('declares every route from the navigation audit, the Settings index and the tab list', () => {
    const declared = new Set(declaredScreenNames());
    const audit = auditProject(ROOT);
    for (const route of audit.routes) expect(declared.has(route.name)).toBe(true);
    const indexSource = fs.readFileSync(path.join(ROOT, 'src/search/settingsIndex.generated.ts'), 'utf8');
    const indexRoutes = [...new Set([...indexSource.matchAll(/route: "([A-Za-z0-9_]+)"/g)].map((match) => match[1]))];
    for (const route of indexRoutes) expect(declared.has(route)).toBe(true);
    for (const tab of ['HomeTab', 'ChatsTab', 'ProjectsTab', 'ModelsTab', 'SettingsTab', 'EmergencyTab', 'AgentsTab', 'ArtifactsTab', 'ToolsTab', 'TasksTab', 'MoreTab', 'LibraryTab', 'BriefTab', 'RecorderTab', 'LanguageTab', 'CompassTab', 'PhrasesTab', 'SurvivalTab']) {
      expect(declared.has(tab)).toBe(true);
    }
  });

  it('keeps core screens and special screens separate and references only registered operations', () => {
    const core = new Set(CORE_SCREENS);
    expect(core.size).toBe(CORE_SCREENS.length);
    for (const screen of declaredScreenNames()) {
      const requirement = screenRequirement(screen);
      expect(requirement).toBeDefined();
      const operations = [...(requirement?.operations ?? []), ...(requirement?.optional ?? [])];
      expect(new Set(operations).size).toBe(operations.length);
      for (const operation of operations) expect(OPERATION_IDS).toContain(operation);
      if ((requirement?.operations ?? []).length === 0 && !requirement?.optional) expect(core.has(screen)).toBe(true);
    }
    // Special screens that need platform operations must not sit in the core list as an implicit fallback.
    for (const screen of ['Database', 'Telegram', 'VoiceLab', 'CanvasWidget', 'WidgetStudio', 'WidgetDesigner', 'Browser', 'Trail', 'Sensors', 'StormWatch', 'Pedometer', 'MetalDetector', 'PdfForms', 'Schedule', 'AndroidAgentMode', 'CodeSandbox', 'HypothesisLab', 'McpServers', 'SshHosts']) {
      expect(core.has(screen)).toBe(false);
      expect(SCREEN_MANIFEST[screen]).toBeDefined();
    }
  });

  it('derives screen availability from operations and fails closed on unknown screens', () => {
    const levels: Array<[string, string, string, string]> = [
      ['Database', 'none', 'none', 'full'],
      ['WidgetStudio', 'full', 'full', 'full'],
      ['CanvasWidget', 'full', 'none', 'none'],
      ['WidgetDesigner', 'none', 'none', 'none'],
      ['VoiceLab', 'full', 'none', 'partial'],
      ['AndroidAgentMode', 'full', 'none', 'none'],
      ['CodeSandbox', 'full', 'full', 'full'],
      ['HypothesisLab', 'full', 'full', 'full'],
      ['McpServers', 'full', 'full', 'full'],
      ['SshHosts', 'full', 'full', 'full'],
      ['Telegram', 'none', 'none', 'full'],
      ['Browser', 'full', 'none', 'full'],
      ['Emergency', 'full', 'full', 'none'],
      ['AtlasHub', 'full', 'full', 'none'],
      ['StormWatch', 'full', 'none', 'none'],
      ['Pedometer', 'full', 'none', 'none'],
      ['MetalDetector', 'full', 'none', 'none'],
      ['Compass', 'full', 'partial', 'none'],
      ['Trail', 'full', 'partial', 'none'],
      ['Sensors', 'full', 'partial', 'none'],
      ['NoiseMeter', 'full', 'partial', 'partial'],
      ['Schedule', 'full', 'partial', 'full'],
      ['PdfForms', 'full', 'none', 'none'],
      ['GameSheets', 'full', 'full', 'full'],
      ['Chat', 'full', 'full', 'full'],
      ['LocalApi', 'full', 'full', 'full'],
    ];
    for (const [screen, android, web, windows] of levels) {
      expect(supportLevel(screen, 'android')).toBe(android);
      expect(supportLevel(screen, 'web')).toBe(web);
      expect(supportLevel(screen, 'windows')).toBe(windows);
    }
    expect(supportLevel('NoSuchScreen', 'android')).toBe('none');
    expect(isScreenShown('NoSuchScreen', 'web')).toBe(false);
  });

  it('reports availability, needs-setup and unavailable with a reason and action for each build', () => {
    const databaseAndroid = featureAvailability('Database', 'android');
    expect(databaseAndroid).toMatchObject({ declared: true, level: 'none', status: 'unavailable', available: false });
    expect(databaseAndroid.reason).toMatch(/Windows app/);
    expect(databaseAndroid.action).toMatch(/Windows/);
    const trailWeb = featureAvailability('Trail', 'web');
    expect(trailWeb).toMatchObject({ level: 'partial', status: 'needs-setup', available: true });
    expect(trailWeb.missing.map((entry) => entry.operation).sort()).toEqual(['background-tasks', 'location', 'motion-sensors']);
    const scheduleWeb = featureAvailability('Schedule', 'web');
    expect(scheduleWeb.status).toBe('needs-setup');
    expect(scheduleWeb.reason).toMatch(/tab stays open/);
    const windows = featureAvailability('VoiceLab', 'windows');
    expect(windows.status).toBe('needs-setup');
    expect(windows.available).toBe(true);
    expect(windows.reason).toMatch(/Voicebox/);
    expect(windows.allOperations.map((entry) => entry.operation)).toEqual(['voice-clone']);
    const androidAgent = featureAvailability('AndroidAgentMode', 'android');
    expect(androidAgent.status).toBe('available');
    expect(featureAvailability('AndroidAgentMode', 'web').available).toBe(false);
    expect(featureAvailability('AndroidAgentMode', 'windows').reason).toMatch(/Android app/);
    const studio = featureAvailability('WidgetStudio', 'windows');
    expect(studio.status).toBe('available');
    expect(studio.notes.map((entry) => entry.operation)).toEqual(['home-widgets']);
    expect(studio.actions).toEqual(expect.arrayContaining(['open', 'design-widget', 'publish-home-screen']));
    expect(featureAvailability('CanvasWidget', 'windows').missing.map((entry) => entry.operation)).toEqual(['home-widgets']);
  });

  it('declares explicit feature entries and notes for the key audit screens', () => {
    const keyScreens = ['AndroidAgentMode', 'CodeSandbox', 'HypothesisLab', 'SshHosts', 'McpServers', 'WidgetStudio', 'VoiceLab', 'Telegram', 'Backup', 'LocalApi'];
    for (const screen of keyScreens) expect(screenRequirement(screen)).toBeDefined();
    for (const screen of ['AndroidAgentMode', 'CodeSandbox', 'HypothesisLab', 'SshHosts', 'McpServers', 'WidgetStudio', 'VoiceLab']) {
      expect(CORE_SCREENS).not.toContain(screen);
      expect((SCREEN_MANIFEST[screen].note ?? '').length).toBeGreaterThan(10);
    }
  });

  it('filters Search and Settings entries with the same declaration on every target', () => {
    for (const target of BUILD_TARGETS) {
      const destinations = listDestinations(target);
      const settings = listSettings(target);
      for (const destination of destinations) expect(isScreenShown(destination.route, target)).toBe(true);
      for (const setting of settings) expect(isScreenShown(setting.route, target)).toBe(true);
      expect(destinations.some((entry) => entry.route === 'Browser')).toBe(target !== 'web');
      expect(destinations.some((entry) => entry.route === 'Pedometer')).toBe(target === 'android');
    }
    const webDestinations = listDestinations('web').map((entry) => entry.route);
    expect(webDestinations).not.toContain('Browser');
    expect(webDestinations).not.toContain('VoiceLab');
    expect(listDestinations('windows').map((entry) => entry.route)).not.toContain('Compass');
    const settingsRoutes = (target: Parameters<typeof isScreenShown>[1]) => [...SETTINGS_CATEGORIES.flatMap((category) => category.items.map((item) => item.screen)), ...SETTINGS_PLACES.map((item) => item.screen), ...SETTINGS_SHORTCUTS.map((item) => item.screen)].filter((screen) => isScreenShown(screen, target));
    expect(settingsRoutes('windows')).toContain('Telegram');
    expect(settingsRoutes('android')).not.toContain('Telegram');
    expect(settingsRoutes('web')).not.toContain('Telegram');
  });
});
