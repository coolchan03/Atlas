/**
 * Capability registry integration (audit F22): Settings, Search, the Tools library, the model tool schema, the
 * capability report and the execution boundary all agree for Android, the web and Windows. A feature that is
 * unavailable is filtered in every list and refused if a stale tool call reaches execution.
 */
import { Platform } from 'react-native';
import {
  BUILD_TARGETS, featureAvailability, isScreenShown, shownOnly, type BuildTarget,
} from '../../../src/platform/featureSupport';
import { toolAvailableOnTarget, toolUnavailableReason, unavailableToolIds } from '../../../src/platform/toolAvailability';
import { listDestinations, listSettings } from '../../../src/search/searchIndex';
import { SETTINGS_CATEGORIES, SETTINGS_PLACES, SETTINGS_SHORTCUTS } from '../../../src/settings/settingsCategories';
import { APP_UTILITIES, utilityUnavailable } from '../../../src/toolsLibrary/appUtilities';
import { getToolsAsOpenAISchema } from '../../../src/services/tools/registry';
import { toolsForConversation } from '../../../src/services/tools/chatTools';
import { executeToolCall } from '../../../src/services/tools/handlers';
import { buildCapabilities } from '../../../src/workcenter/capabilities';

type Host = { atlasHost?: unknown; document?: unknown };

async function withTarget<T>(target: BuildTarget, run: () => Promise<T> | T): Promise<T> {
  const g = globalThis as Host;
  const host = g.atlasHost;
  const doc = g.document;
  const prev = Object.getOwnPropertyDescriptor(Platform, 'OS');
  delete g.atlasHost;
  delete g.document;
  if (target === 'windows') g.atlasHost = { shell: { run: async () => ({}) } };
  if (target === 'web') Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  try { return await run(); } finally {
    if (host === undefined) delete g.atlasHost; else g.atlasHost = host;
    if (doc === undefined) delete g.document; else g.document = doc;
    if (prev) Object.defineProperty(Platform, 'OS', prev);
    else Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  }
}

const TOOL_IDS = ['run_shell', 'query_database', 'browse_open', 'calendar_events', 'edit_calendar_event', 'email', 'web_search', 'calculator'];
const schemaNames = (ids: string[]) => getToolsAsOpenAISchema(ids).map((schema) => schema.function.name).sort();

describe('capability filtering across the app', () => {
  it.each(BUILD_TARGETS.map((target) => [target]))('filters Tools library, Settings and Search consistently on %s', async (target) => {
    await withTarget(target, () => {
      for (const utility of APP_UTILITIES) {
        expect(utilityUnavailable(utility) === undefined).toBe(isScreenShown(utility.route, target));
      }
      const settingsItems = [
        ...SETTINGS_CATEGORIES.flatMap((category) => category.items),
        ...SETTINGS_PLACES,
        ...SETTINGS_SHORTCUTS,
      ];
      const shownSettings = shownOnly(settingsItems, (item) => item.screen, target);
      for (const item of shownSettings) expect(featureAvailability(item.screen, target).status).not.toBe('unavailable');
      for (const destination of listDestinations(target)) expect(isScreenShown(destination.route, target)).toBe(true);
      for (const setting of listSettings(target)) expect(isScreenShown(setting.route, target)).toBe(true);
      const hidden = settingsItems.filter((item) => !isScreenShown(item.screen, target));
      for (const item of hidden) expect(featureAvailability(item.screen, target).reason.length).toBeGreaterThan(10);
    });
  });

  it.each(BUILD_TARGETS.map((target) => [target]))('agrees between the tool schema, chat tool list, report and execution on %s', async (target) => {
    await withTarget(target, async () => {
      const offered = schemaNames(TOOL_IDS);
      for (const id of TOOL_IDS) {
        const expected = toolAvailableOnTarget(id, target)
          && toolUnavailableReason(id, target, { apiKeys: { xai: true, github: true }, checkHost: true }) === undefined;
        expect(offered.includes(id)).toBe(expected);
        if (!expected) {
          const refused = await executeToolCall({ id: `refuse-${id}`, name: id, arguments: {} });
          expect(refused.content).toBe('');
          expect(refused.error).toMatch(/cannot run the/);
        }
      }
      const chatTools = toolsForConversation({ enabledTools: TOOL_IDS });
      for (const id of chatTools) {
        expect(toolAvailableOnTarget(id, target)).toBe(true);
        expect(offered).toContain(id);
      }
      for (const id of unavailableToolIds(target).filter((toolId) => TOOL_IDS.includes(toolId))) {
        expect(chatTools).not.toContain(id);
      }
      const report = buildCapabilities({ target, toolIds: offered });
      expect(report.platformOnly).toEqual(unavailableToolIds(target));
      expect(report.needsSetup.length).toBeGreaterThan(0);
      expect(report.needsSetup.every((entry) => entry.reason.length > 10 && entry.action.length > 5)).toBe(true);
    });
  });

  it('does not offer the unavailable Android and Windows tools after a target switch without restart', async () => {
    await withTarget('android', () => {
      expect(schemaNames(TOOL_IDS)).toEqual(['browse_open', 'calculator', 'calendar_events', 'edit_calendar_event', 'web_search']);
      expect(isScreenShown('Database')).toBe(false);
      expect(isScreenShown('VoiceLab')).toBe(true);
      expect(isScreenShown('AndroidAgentMode')).toBe(true);
      expect(isScreenShown('WidgetStudio')).toBe(true);
    });
    await withTarget('windows', () => {
      expect(schemaNames(TOOL_IDS)).toEqual(['browse_open', 'calculator', 'run_shell', 'web_search']);
      expect(isScreenShown('Database')).toBe(true);
      expect(isScreenShown('VoiceLab')).toBe(true);
      expect(featureAvailability('VoiceLab').status).toBe('needs-setup');
      expect(isScreenShown('AndroidAgentMode')).toBe(false);
      expect(isScreenShown('WidgetStudio')).toBe(true);
      expect(featureAvailability('Database').status).toBe('available');
      expect(featureAvailability('Recorder').status).toBe('needs-setup');
    });
    await withTarget('web', () => {
      expect(schemaNames(TOOL_IDS)).toEqual(['calculator', 'web_search']);
      expect(isScreenShown('Browser')).toBe(false);
      expect(isScreenShown('VoiceLab')).toBe(false);
      expect(isScreenShown('WidgetStudio')).toBe(true);
      expect(isScreenShown('AndroidAgentMode')).toBe(false);
      expect(featureAvailability('Schedule').status).toBe('needs-setup');
    });
  });
});
