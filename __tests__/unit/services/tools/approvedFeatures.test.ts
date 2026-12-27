/** The approved person, calendar, draft, spreadsheet and plan tools exist, are offered, match the right messages and ask at the right time. */
import { AVAILABLE_TOOLS, getToolsAsOpenAISchema } from '../../../../src/services/tools/registry';
import { AGENT_MODE_TOOL_IDS, TOOL_GROUPS, canonicalizeToolIds, groupIsOn, toolsForConversation, withGroup } from '../../../../src/services/tools/chatTools';
import { AGENT_MODE_WEB_TOOL_IDS, agentModeToolsFor } from '../../../../src/assistant/agentModeCopy';
import { classifyTool, needsApproval } from '../../../../src/services/tools/toolPolicy';
import { relevantTools } from '../../../../src/services/tools/relevantTools';
import { approvalPromptInfo } from '../../../../src/services/tools/toolGate';
import { DEFAULT_AGENTS } from '../../../../src/stores/agentStore';

const APPROVED = [
  'ask_person', 'calendar_events', 'add_calendar_event', 'edit_calendar_event', 'draft_message',
  'manage_document', 'clipboard_copy', 'share_text', 'step_plan', 'work_in_steps', 'work_plan', 'queue_for_approval',
];

describe('approved tools are complete and offered', () => {
  it('defines every approved tool as visible in the registry', () => {
    for (const id of APPROVED) {
      const tool = AVAILABLE_TOOLS.find((t) => t.id === id);
      expect(tool).toBeDefined();
      expect(tool?.hidden).toBeFalsy();
      expect(tool?.description).toBeTruthy();
    }
    expect(getToolsAsOpenAISchema(['ask_person', 'edit_calendar_event', 'draft_message']).map((t) => t.function.name))
      .toEqual(expect.arrayContaining(['ask_person', 'edit_calendar_event', 'draft_message']));
  });

  it('does not list hidden legacy tools in a permission group, so its switch stays in sync', () => {
    const visible = new Set(AVAILABLE_TOOLS.filter((t) => !t.hidden).map((t) => t.id));
    for (const group of TOOL_GROUPS) for (const id of group.tools) expect(visible.has(id)).toBe(true);
    for (const group of TOOL_GROUPS) expect(canonicalizeToolIds(withGroup([], group.tools, true))).toEqual(group.tools);
    const files = TOOL_GROUPS.find((g) => g.id === 'files')!.tools;
    expect(groupIsOn(files, toolsForConversation({ enabledTools: files }))).toBe(true);
  });

  it('puts the calendar, question, draft and plan tools in the permission groups', () => {
    const calendar = TOOL_GROUPS.find((g) => g.id === 'calendar')!.tools;
    expect(calendar).toEqual(['calendar_events', 'add_calendar_event', 'edit_calendar_event']);
    expect(TOOL_GROUPS.find((g) => g.id === 'phone')!.tools).toEqual(expect.arrayContaining(['ask_person', 'draft_message', 'clipboard_copy', 'share_text']));
    expect(TOOL_GROUPS.find((g) => g.id === 'steps')!.tools).toEqual(expect.arrayContaining(['step_plan', 'work_in_steps']));
    expect(TOOL_GROUPS.find((g) => g.id === 'agent')!.tools).toContain('queue_for_approval');
  });

  it('gives Agent mode the approved tools on every build, with phone calendar tools hidden on the web and Windows', () => {
    for (const id of ['ask_person', 'calendar_events', 'add_calendar_event', 'edit_calendar_event', 'draft_message', 'clipboard_copy', 'share_text', 'step_plan', 'work_in_steps', 'work_plan', 'queue_for_approval']) {
      expect(AGENT_MODE_TOOL_IDS).toContain(id);
    }
    for (const id of ['ask_person', 'add_calendar_event', 'draft_message', 'queue_for_approval']) {
      expect(AGENT_MODE_WEB_TOOL_IDS).toContain(id);
    }
    for (const id of ['calendar_events', 'edit_calendar_event']) {
      expect(AGENT_MODE_WEB_TOOL_IDS).not.toContain(id);
    }
    expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'android')).toEqual(expect.arrayContaining(['calendar_events', 'edit_calendar_event', 'ask_person', 'draft_message', 'queue_for_approval']));
    expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'web')).toEqual(expect.arrayContaining(['ask_person', 'add_calendar_event', 'draft_message', 'queue_for_approval']));
    for (const target of ['web', 'windows'] as const) {
      expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS, target)).not.toContain('calendar_events');
      expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS, target)).not.toContain('edit_calendar_event');
    }

    const Platform = require('react-native').Platform;
    const prev = Object.getOwnPropertyDescriptor(Platform, 'OS');
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const names = getToolsAsOpenAISchema(['calendar_events', 'add_calendar_event', 'edit_calendar_event', 'ask_person', 'draft_message'])
        .map((t) => t.function.name);
      expect(names).toHaveLength(3);
      expect(names).toEqual(expect.arrayContaining(['add_calendar_event', 'ask_person', 'draft_message']));
    } finally {
      if (prev) Object.defineProperty(Platform, 'OS', prev);
    }
  });

  it('picks the approved tools for matching messages and keeps them out of small talk', () => {
    const enabled = ['ask_person', 'calendar_events', 'add_calendar_event', 'edit_calendar_event', 'draft_message', 'manage_document', 'clipboard_copy', 'share_text', 'step_plan', 'work_in_steps', 'work_plan', 'queue_for_approval'];
    expect(relevantTools('Move my dentist appointment to Friday', enabled)).toEqual(expect.arrayContaining(['edit_calendar_event', 'calendar_events']));
    expect(relevantTools('Ask me which invoice before you file it', enabled)).toContain('ask_person');
    expect(relevantTools('Read the budget spreadsheet and fill in row 4', enabled)).toEqual(expect.arrayContaining(['manage_document']));
    expect(relevantTools('Copy that to the clipboard and share it', enabled)).toEqual(expect.arrayContaining(['clipboard_copy', 'share_text']));
    expect(relevantTools('Make a plan for this long task', enabled)).toEqual(expect.arrayContaining(['work_plan', 'step_plan']));
    expect(relevantTools('Draft a text to Sam that I am late', enabled)).toContain('draft_message');
    expect(relevantTools('thanks, that was helpful', enabled)).toEqual([]);
  });

  it('asks for risky changes and saves drafts without a prompt', () => {
    for (const id of ['ask_person', 'step_plan', 'work_plan']) expect(needsApproval(classifyTool(id))).toBe(false);
    expect(needsApproval(classifyTool('manage_document', { action: 'read' }))).toBe(false);
    expect(needsApproval(classifyTool('manage_document', { action: 'edit' }))).toBe(true);
    expect(classifyTool('queue_for_approval')).toBe('edit');
    expect(classifyTool('calendar_events')).toBe('read');
    for (const id of ['add_calendar_event', 'edit_calendar_event', 'draft_message', 'clipboard_copy', 'share_text']) {
      expect(needsApproval(classifyTool(id))).toBe(true);
      expect(approvalPromptInfo({ name: id, arguments: { ref: '1', title: 'x', text: 'x', body: 'x', kind: 'text', question: 'q' }, context: { userMessage: 'Move my appointment and draft it' } }, undefined).prompt).toBe(true);
    }
    expect(approvalPromptInfo({ name: 'queue_for_approval', arguments: { title: 'Reply', body: 'Done' } }, undefined).prompt).toBe(false);
    expect(approvalPromptInfo({ name: 'draft_message', arguments: { kind: 'text', to: 'Sam', body: 'Hi' }, context: { userMessage: 'Draft a text to Sam' } }, undefined).prompt).toBe(false);
    expect(approvalPromptInfo({ name: 'add_calendar_event', arguments: { title: 'Dentist', start: '2026-12-11T09:00' }, context: { userMessage: 'Add a dentist appointment to my calendar' } }, undefined).prompt).toBe(true);
  });

  it('tells the built-in assistant how to use the approved tools', () => {
    const prompt = DEFAULT_AGENTS.find((a) => a.id === 'phone-assistant')!.systemPrompt;
    for (const name of ['ask_person', 'manage_document', 'edit_calendar_event', 'draft_message', 'clipboard_copy', 'share_text', 'work_plan', 'queue_for_approval']) expect(prompt).toContain(name);
    const tools = DEFAULT_AGENTS.find((a) => a.id === 'phone-assistant')!.enabledTools ?? [];
    expect(tools).toEqual(expect.arrayContaining(['ask_person', 'manage_document', 'edit_calendar_event', 'draft_message', 'clipboard_copy', 'share_text', 'work_plan', 'queue_for_approval']));
  });
});
