import { AVAILABLE_TOOLS, getToolsAsOpenAISchema } from '../../../../src/services/tools/registry';
import { AGENT_MODE_TOOL_IDS, TOOL_GROUPS } from '../../../../src/services/tools/chatTools';
import { AGENT_MODE_WEB_TOOL_IDS } from '../../../../src/assistant/agentModeCopy';
import { classifyTool, needsApproval } from '../../../../src/services/tools/toolPolicy';
import { relevantTools } from '../../../../src/services/tools/relevantTools';
import { toolTimeoutFor } from '../../../../src/services/generationToolLoop';

describe('helper agents and AI-written skills', () => {
  it('are visible tools in their own permission groups and in Agent mode on every build', () => {
    for (const id of ['delegate_task', 'save_skill']) {
      const tool = AVAILABLE_TOOLS.find((t) => t.id === id);
      expect(tool).toBeDefined();
      expect(tool?.hidden).toBeFalsy();
      expect(tool?.description).toBeTruthy();
      expect(AGENT_MODE_TOOL_IDS).toContain(id);
      expect(AGENT_MODE_WEB_TOOL_IDS).toContain(id);
      expect(TOOL_GROUPS.flatMap((group) => group.tools)).toContain(id);
      expect(getToolsAsOpenAISchema([id]).map((t) => t.function.name)).toEqual([id]);
    }
    expect(TOOL_GROUPS.find((group) => group.id === 'helpers')?.tools).toEqual(['delegate_task']);
    expect(TOOL_GROUPS.find((group) => group.id === 'skillsave')?.tools).toEqual(['save_skill', 'improve_skill']);
  });

  it('are offered only for matching messages and delegate helpers need no extra yes', () => {
    const enabled = ['delegate_task', 'save_skill', 'calculator'];
    expect(relevantTools('Delegate the two checks to helper agents in parallel', enabled)).toEqual(expect.arrayContaining(['delegate_task']));
    expect(relevantTools('Save these steps as a reusable skill for next time', enabled)).toEqual(expect.arrayContaining(['save_skill']));
    expect(relevantTools('thanks, that was helpful', enabled)).toEqual([]);
    expect(classifyTool('delegate_task')).toBe('read');
    expect(needsApproval(classifyTool('delegate_task'))).toBe(false);
    expect(classifyTool('save_skill')).toBe('edit');
    expect(toolTimeoutFor('delegate_task')).toBe(10 * 60 * 1000);
  });
});
