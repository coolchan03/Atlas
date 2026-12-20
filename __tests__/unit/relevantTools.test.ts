import { relevantTools } from '../../src/services/tools/relevantTools';
import { classifyTool, needsApproval } from '../../src/services/tools/toolPolicy';

const ALL = ['web_search', 'calculator', 'get_current_datetime', 'my_location', 'add_calendar_event', 'write_file', 'draft_message', 'remember', 'search_knowledge_base', 'read_attached_document', 'mcp_server_tool'];

describe('sending only the tools a message needs', () => {
  it('sends none of the built-in tools for small talk, and keeps tools from servers', () => {
    expect(relevantTools('thanks, that was helpful', ALL)).toEqual(['mcp_server_tool']);
  });
  it('picks the tools that fit the message', () => {
    expect(relevantTools('what is 15% of 240', ALL)).toEqual(expect.arrayContaining(['calculator']));
    expect(relevantTools('what is the latest news on the election', ALL)).toEqual(expect.arrayContaining(['web_search']));
    expect(relevantTools('add a meeting with Sam to my calendar tomorrow', ALL)).toEqual(expect.arrayContaining(['add_calendar_event', 'get_current_datetime']));
    expect(relevantTools('how far is the car from camp', ALL)).toContain('my_location');
    expect(relevantTools('email my landlord that the rent is late', ALL)).toContain('draft_message');
    expect(relevantTools('which way is the car', ALL)).not.toContain('calculator');
  });
  it('keeps a tool already used in this chat for the follow-up', () => {
    expect(relevantTools('and for 300?', ALL, { used: ['calculator'] })).toContain('calculator');
  });
  it('requires approval before a tool reads precise device location', () => {
    expect(classifyTool('my_location')).toBe('sensitive-read');
    expect(needsApproval(classifyTool('my_location'))).toBe(true);
  });
  it('keeps enabled skill activation available for the model to choose', () => {
    expect(relevantTools('hello', ['activate_skill'])).toEqual(['activate_skill']);
  });
  it('offers scoped attachment reading for document questions and treats it as read-only', () => {
    expect(relevantTools('Find the unique sentence near the end of the attached document', ALL)).toContain('read_attached_document');
    expect(relevantTools('and what about the fees?', ['read_attached_document'], { chatHasAttachments: true })).toContain('read_attached_document');
    expect(relevantTools('and what about the fees?', ['read_attached_document'])).toEqual([]);
    expect(classifyTool('read_attached_document')).toBe('read');
    expect(needsApproval(classifyTool('read_attached_document'))).toBe(false);
  });
  it('keeps the consolidated document tool available for a follow-up about a chat attachment', () => {
    expect(relevantTools('and what about the fees?', ['manage_document'], { chatHasAttachments: true })).toContain('manage_document');
    expect(relevantTools('and what about the fees?', ['manage_document'])).toEqual([]);
  });
  it('keeps knowledge-base search only in a project that has documents', () => {
    expect(relevantTools('summarise my notes', ALL, { projectHasDocs: true })).toContain('search_knowledge_base');
    expect(relevantTools('summarise my notes', ALL)).not.toContain('search_knowledge_base');
  });
  it('offers the GitHub changing tools only when the message is about GitHub or a repo, and keeps the read tools', () => {
    const tools = ['github_list', 'github_read', 'github_upload', 'github_pull', 'github_publish', 'github_merge_pr', 'github_run_workflow'];
    expect(relevantTools('publish my branch to github', tools)).toEqual(expect.arrayContaining(['github_publish', 'github_merge_pr', 'github_run_workflow', 'github_upload', 'github_pull']));
    expect(relevantTools('write me a poem about the sea', tools)).toEqual(['github_list', 'github_read']);
  });
  it('sends far fewer tools than it was given for a typical message', () => {
    expect(relevantTools('write me a poem about the sea', ALL).length).toBeLessThan(ALL.length / 2);
  });
});

describe('coding tools are only sent when the message needs them', () => {
  const CODER = ['coding_task', 'coding_tasks', 'search_code', 'run_code', 'run_checks', 'check_page', 'debug_code', 'step_plan', 'goal', 'deep_research', 'list_files', 'write_file', 'run_shell', 'git_pull_request'];
  it('sends a small set for a small website job', () => {
    const picked = relevantTools('create a test news website', CODER);
    expect(picked).toContain('coding_task');
    expect(picked).toContain('run_checks');
    expect(picked).not.toContain('debug_code');
    expect(picked).not.toContain('git_pull_request');
    expect(picked).not.toContain('deep_research');
    expect(picked.length).toBeLessThan(CODER.length / 2);
  });
  it('sends no coding tools for a poem in a normal chat', () => {
    const picked = relevantTools('write me a poem about the sea', CODER);
    expect(picked).not.toContain('coding_task');
    expect(picked).not.toContain('debug_code');
  });
  it('keeps the core coding tools in a coding chat for short follow-ups like continue', () => {
    const picked = relevantTools('continue', CODER, { codingChat: true });
    expect(picked).toEqual(expect.arrayContaining(['coding_task', 'coding_tasks', 'search_code']));
  });
});

describe('web lookups need no approval', () => {
  it('runs web_search, read_url and GitHub reads without a prompt, while sends still ask', () => {
    for (const name of ['web_search', 'read_url', 'github_read', 'github_list']) expect(needsApproval(classifyTool(name))).toBe(false);
    expect(needsApproval(classifyTool('github_create_pull_request'))).toBe(true);
    expect(needsApproval(classifyTool('browse_click'))).toBe(true);
    expect(needsApproval(classifyTool('run_shell'))).toBe(true);
  });
});

describe('the draft text or email tool is only offered when the person means to reach someone', () => {
  const offered = (m: string) => relevantTools(m, ['draft_message']).includes('draft_message');
  it('is offered for texting, emailing or calling a person', () => {
    for (const m of ['text my wife that I am running late', 'email Sam the report', 'send a message to the landlord', 'tell him I am late', 'call mum', 'reply to Dana', 'draft an email to my boss']) expect(offered(m)).toBe(true);
  });
  it('is not offered when the person is asking the assistant to answer or tell them something', () => {
    for (const m of ['tell me something interesting', 'tell me about volcanoes', 'can you tell me what a fund is', 'text me the steps here', 'message me back with the answer', 'what is the message of this poem', 'tell us a story', 'Tell Me something fun', 'Message me back', 'explain how to call a function in Python']) expect(offered(m)).toBe(false);
  });
});
