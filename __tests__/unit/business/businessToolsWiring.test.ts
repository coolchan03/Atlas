import { AVAILABLE_TOOLS, getToolsAsOpenAISchema } from '../../../src/services/tools/registry';
import { executeToolCall } from '../../../src/services/tools/handlers';
import { classifyTool, needsApproval } from '../../../src/services/tools/toolPolicy';
import { relevantTools } from '../../../src/services/tools/relevantTools';
import { isToolDeclared, toolAvailableOnTarget } from '../../../src/platform/toolAvailability';
import { AGENT_MODE_TOOL_IDS, PROJECT_KIND_TOOLS, TOOL_GROUPS, toolsForConversation } from '../../../src/services/tools/chatTools';
import { agentModeToolsFor } from '../../../src/assistant/agentModeCopy';
import { DEFAULT_SETTINGS } from '../../../src/stores/appStore';
import { DEFAULT_AGENTS } from '../../../src/stores/agentStore';

const call = (name: string, args: Record<string, unknown> = {}) =>
  executeToolCall({ id: `call-${name}`, name, arguments: args });

describe('calendar and business tools are registered, offered and safe', () => {
  it('defines both visible tools and declares them on every build', () => {
    for (const id of ['calendar_helper', 'business_playbook'] as const) {
      const tool = AVAILABLE_TOOLS.find((t) => t.id === id);
      expect(tool).toBeDefined();
      expect(tool?.hidden).toBeFalsy();
      expect(tool?.description).toMatch(/ALWAYS use this tool/);
      expect(isToolDeclared(id)).toBe(true);
      for (const target of ['android', 'web', 'windows'] as const) expect(toolAvailableOnTarget(id, target)).toBe(true);
      expect(classifyTool(id)).toBe('read');
      expect(needsApproval(classifyTool(id))).toBe(false);
      expect(TOOL_GROUPS.find((group) => group.id === 'business')?.tools).toContain(id);
      expect(AGENT_MODE_TOOL_IDS).toContain(id);
      expect(PROJECT_KIND_TOOLS.business).toContain(id);
      expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'android')).toContain(id);
      expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'web')).toContain(id);
      expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'windows')).toContain(id);
      expect(toolsForConversation({ enabledTools: [id] })).toContain(id);
    }
    const schema = getToolsAsOpenAISchema(['calendar_helper', 'business_playbook', 'web_search']).map((t) => t.function.name);
    expect(schema).toEqual(expect.arrayContaining(['calendar_helper', 'business_playbook']));
    // Both are read-only defaults in regular chats and in Shelly's own tool list.
    expect(DEFAULT_SETTINGS.enabledTools).toEqual(expect.arrayContaining(['calendar_helper', 'business_playbook']));
    expect(DEFAULT_AGENTS.find((agent) => agent.id === 'phone-assistant')?.enabledTools).toEqual(expect.arrayContaining(['calendar_helper', 'business_playbook']));
  });

  it('matches calendar, holiday, social marketing and business messages to the right tools', () => {
    const enabled = ['calendar_helper', 'business_playbook', 'web_search'];
    expect(relevantTools('When is Administrative Professionals Day in 2026?', enabled)).toContain('calendar_helper');
    expect(relevantTools('Make me a social media marketing calendar for my bakery', enabled)).toEqual(expect.arrayContaining(['business_playbook', 'calendar_helper']));
    expect(relevantTools('Find subreddits and Facebook groups for restaurant bookkeeping', enabled)).toContain('business_playbook');
    expect(relevantTools('thanks, that was helpful', enabled)).toEqual([]);
  });

  it('runs both through the tool dispatcher', async () => {
    const calendar = await call('calendar_helper', { action: 'weekday', date: '2026-01-01' });
    expect(calendar.error).toBeUndefined();
    expect(calendar.content).toMatch(/Thursday/);
    const holiday = await call('calendar_helper', { action: 'holidays', year: '2026', region: 'US', query: 'Secretary' });
    expect(holiday.error).toBeUndefined();
    expect(holiday.content).toContain("Administrative Professionals Day (Secretary's Day)");
    const business = await call('business_playbook', { action: 'find_communities', niche: 'dentists', location: 'Ohio' });
    expect(business.error).toBeUndefined();
    expect(business.content).toContain('site:reddit.com/r dentists');
    expect(business.content).toContain('site:facebook.com/groups dentists Ohio');
    const bad = await call('calendar_helper', { action: 'weekday', date: '2026-02-30' });
    expect(bad.error).toMatch(/real date/);
  });
});
