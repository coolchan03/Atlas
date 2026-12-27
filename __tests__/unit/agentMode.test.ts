/** Agent mode gives the chat its platform's tools: the computer set on Windows, only the websites and web tools on Android, iOS and the web. */
import { AGENT_MODE_TOOL_IDS, toolsForConversation } from '../../src/services/tools/chatTools';
import { agentModeToolsFor, agentModeSummary, agentModeBannerNote, agentModeIsWebOnly, browserHelpBody } from '../../src/assistant/agentModeCopy';
import { useChatStore } from '../../src/stores/chatStore';
import { useAppStore } from '../../src/stores/appStore';
import { startAgentChat } from '../../src/chats/startAgentChat';

describe('agent mode', () => {
  it('keeps Agent mode to websites and web tools on Android, iOS and the web, and gives Windows the computer tools', () => {
    expect(agentModeIsWebOnly('android')).toBe(true);
    expect(agentModeIsWebOnly('web')).toBe(true);
    expect(agentModeIsWebOnly('windows')).toBe(false);
    const android = agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'android');
    expect(android).toEqual(expect.arrayContaining(['browse_open', 'web_search', 'read_url', 'deep_research']));
    expect(android).not.toContain('screen_look');
    expect(android).not.toContain('run_shell');
    expect(android).not.toContain('open_in_vscode');
    const host = globalThis as { atlasHost?: unknown };
    host.atlasHost = { shell: { run: async () => ({}) }, db: { query: async () => ({}) }, ext: async () => ({}) };
    try {
      const windows = agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'windows');
      expect(windows).toContain('screen_look');
      expect(windows).toContain('run_shell');
    } finally {
      delete host.atlasHost;
    }
    expect(agentModeSummary('android')).not.toMatch(/computer|desktop|PowerShell/i);
    expect(agentModeSummary('windows')).toContain('computer');
    expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS)).toEqual(android);
  });

  it('adds the website and web tools on Android and the web when agent mode is on', () => {
    expect(AGENT_MODE_TOOL_IDS).toEqual(expect.arrayContaining(['screen_look', 'screen_click', 'run_shell', 'browse_open', 'run_code', 'manage_document', 'work_in_steps', 'step_plan', 'write_book', 'start_long_run', 'schedule_task', 'goal', 'search_chats']));
    const on = toolsForConversation({ enabledTools: [], agentMode: true });
    expect(on).toEqual(expect.arrayContaining(['browse_open', 'browse_click', 'web_search', 'read_url', 'deep_research', 'clipboard_copy', 'share_text']));
    expect(on).not.toContain('screen_look');
    expect(on).not.toContain('run_shell');
    expect(toolsForConversation({ enabledTools: [] })).not.toContain('browse_open');
  });

  it('never gives coding-only tools to a non-Coder Agent Mode chat, and keeps them for the Coder (audit F04)', () => {
    const plain = toolsForConversation({ enabledTools: [], agentMode: true });
    for (const id of ['coding_task', 'run_code', 'run_checks', 'run_shell', 'debug_code', 'capture_api', 'plan_worktree']) {
      expect(plain).not.toContain(id);
    }
    expect(plain).toEqual(expect.arrayContaining(['browse_open', 'step_plan', 'goal']));
    const coder = toolsForConversation({ enabledTools: [], agentMode: true, agentId: 'coder' });
    expect(coder).toEqual(expect.arrayContaining(['coding_task', 'run_code', 'run_checks', 'step_plan']));
    const preset = toolsForConversation({ enabledTools: [], agentMode: true, projectId: undefined });
    expect(preset).not.toContain('coding_task');
  });

  it('does not add background job tools in a private chat', () => {
    const tools = toolsForConversation({ enabledTools: [], agentMode: true, isPrivate: true });
    expect(tools).not.toContain('start_role');
    expect(tools).not.toContain('write_book');
    expect(tools).not.toContain('start_long_run');
    expect(tools).toContain('browse_open');
  });

  it('stores the switch on the conversation and keeps the chat tools untouched', () => {
    useChatStore.setState({ conversations: [{ id: 'a', title: 'A', modelId: 'm', messages: [], createdAt: '', updatedAt: '', enabledTools: ['calculator'] } as any], activeConversationId: 'a' });
    useChatStore.getState().setConversationAgentMode('a', true);
    const conv = useChatStore.getState().conversations[0];
    expect(conv.agentMode).toBe(true);
    expect(conv.enabledTools).toEqual(['calculator']);
    useChatStore.getState().setConversationAgentMode('a', false);
    expect(useChatStore.getState().conversations[0].agentMode).toBeUndefined();
  });

  it('gives Android and the web the task tools Agent mode promises: plans, files, books and long jobs', () => {
    const android = agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'android');
    expect(android).toEqual(expect.arrayContaining(['work_in_steps', 'step_plan', 'work_plan', 'goal', 'manage_document', 'write_book', 'start_long_run', 'schedule_task', 'search_chats']));
    expect(android).not.toContain('screen_look');
    expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'web')).toEqual(expect.arrayContaining(['web_search', 'read_url', 'manage_document', 'write_book', 'start_long_run', 'schedule_task']));
    expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'web')).not.toContain('browse_open');
    expect(agentModeSummary('android')).toMatch(/long jobs/i);
  });

  it('advertises only what works on the plain web build: no browser control tools or promises', () => {
    const web = agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'web');
    for (const id of ['browse_open', 'browse_read', 'browse_click', 'browse_type', 'browse_scroll', 'browse_back', 'browse_key', 'browse_autofill']) {
      expect(web).not.toContain(id);
    }
    expect(web).not.toContain('screen_look');
    expect(agentModeSummary('web')).not.toMatch(/browser|websites|fills forms/i);
    expect(agentModeBannerNote('web')).not.toMatch(/browser|websites|fills forms|opens pages/i);
    expect(browserHelpBody('web')).not.toMatch(/Agent mode|fills forms/i);
  });

  it('hides browser tools and Windows-only tools from the model list on each build', () => {
    const Platform = require('react-native').Platform;
    const prev = Object.getOwnPropertyDescriptor(Platform, 'OS');
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const { toolOfferedHere } = require('../../src/services/tools/shellTool');
      const { AVAILABLE_TOOLS, getToolsAsOpenAISchema } = require('../../src/services/tools/registry');
      const browse = AVAILABLE_TOOLS.find((t: { id: string }) => t.id === 'browse_open');
      const search = AVAILABLE_TOOLS.find((t: { id: string }) => t.id === 'web_search');
      expect(toolOfferedHere(browse)).toBe(false);
      expect(toolOfferedHere(search)).toBe(true);
      expect(getToolsAsOpenAISchema(['browse_open', 'web_search', 'screen_look']).map((t: { function: { name: string } }) => t.function.name)).toEqual(['web_search']);
    } finally {
      if (prev) Object.defineProperty(Platform, 'OS', prev);
    }
  });

  it('starts an agent chat when only a remote text model is active', () => {
    const { useRemoteServerStore } = require('../../src/stores');
    useChatStore.setState({ conversations: [], activeConversationId: null } as never);
    useAppStore.setState({ activeModelId: null });
    useRemoteServerStore.setState({ activeServerId: 'srv', activeRemoteTextModelId: 'remote-1', discoveredModels: { srv: [{ id: 'remote-1', name: 'Remote' }] } } as never);
    const id = startAgentChat();
    expect(useChatStore.getState().conversations.find((c) => c.id === id)?.modelId).toBe('remote-1');
    useRemoteServerStore.setState({ activeServerId: null, activeRemoteTextModelId: null, discoveredModels: {} } as never);
  });

  it('starts a first-class agent chat from its own button and shortcut helper', () => {
    useChatStore.setState({ conversations: [], activeConversationId: null } as never);
    useAppStore.setState({ activeModelId: null });
    expect(startAgentChat()).toBeNull();
    useAppStore.setState({ activeModelId: 'm1' });
    const id = startAgentChat();
    const made = useChatStore.getState().conversations.find((c) => c.id === id);
    expect(made?.kind).toBe('agent');
    expect(made?.agentMode).toBe(true);
    expect(useChatStore.getState().activeConversationId).toBe(id);
  });
});
