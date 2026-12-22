import { relevantTools, toolsUsedInChat } from '../../src/services/tools/relevantTools';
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

describe('the random tools and the specialist tool are only sent when the message needs them', () => {
  const FACTS = ['web_search', 'read_url', 'get_current_datetime', 'calculator', 'random_number', 'roll_dice', 'ask_specialist'];
  const STORM = 'Tell me about the bad storms hitting soon. Will I be safe driving from Mississippi to Texas tomorrow? Please search the Internet to check.';
  it('does not send random_number, roll_dice or ask_specialist for a storm and driving question', () => {
    const picked = relevantTools(STORM, FACTS);
    expect(picked).toContain('web_search');
    expect(picked).not.toContain('random_number');
    expect(picked).not.toContain('roll_dice');
    expect(picked).not.toContain('ask_specialist');
  });
  it('sends random_number when the message asks for a random pick', () => {
    for (const m of ['pick a random number from 1 to 10', 'flip a coin', 'give me a lucky number', 'shuffle this list']) expect(relevantTools(m, FACTS)).toContain('random_number');
    expect(relevantTools(STORM, FACTS)).not.toContain('random_number');
  });
  it('sends roll_dice when the message asks for a dice roll', () => {
    for (const m of ['roll a d20 for me', 'roll two dice', 'roll me a die', 'roll for initiative', 'roll 2d6 damage']) expect(relevantTools(m, FACTS)).toContain('roll_dice');
    expect(relevantTools('what is the weather tomorrow', FACTS)).not.toContain('roll_dice');
  });
  it('keeps the dice tool in a game-master chat for story actions', () => {
    expect(relevantTools('I try to climb the wall', ['roll_dice', 'remember', 'calculator'], { gameChat: true })).toEqual(['roll_dice', 'remember']);
    expect(relevantTools('I try to climb the wall', ['roll_dice', 'remember', 'calculator'])).toEqual([]);
  });
});

describe('a tool that failed is not carried over as used', () => {
  const FAILED = 'Tool "ask_specialist" failed (internal): The AI is busy answering a chat. Wait for it to finish (or stop it), then try again.';
  const TURN = [
    { role: 'assistant', toolCalls: [{ id: 'c1', name: 'web_search' }, { id: 'c2', name: 'ask_specialist' }] },
    { role: 'tool', toolCallId: 'c1', content: 'Storm warning for the Gulf Coast.' },
    { role: 'tool', toolCallId: 'c2', content: FAILED },
  ];
  const NEXT = 'Ok but I also just need to know if I will be able to drive or what path to take';
  it('keeps the tools whose calls worked and drops the call whose result says it failed', () => {
    expect(toolsUsedInChat(TURN)).toEqual(['web_search']);
  });
  it('keeps a tool that was called again and worked the second time', () => {
    const twice = [...TURN, { role: 'assistant', toolCalls: [{ id: 'c3', name: 'ask_specialist' }] }, { role: 'tool', toolCallId: 'c3', content: 'Asked Home Chef. Their answer: ...' }];
    expect(toolsUsedInChat(twice)).toEqual(['web_search', 'ask_specialist']);
  });
  it('does not send ask_specialist on the next message after its call failed', () => {
    const picked = relevantTools(NEXT, ['web_search', 'random_number', 'roll_dice', 'ask_specialist'], { used: toolsUsedInChat(TURN) });
    expect(picked).toEqual(['web_search']);
  });
});

describe('tools with no trigger are dropped for small talk and kept when the message needs them', () => {
  const TOOLS = ['browse_open', 'browse_read', 'browse_click', 'browse_type', 'morning_digest', 'queue_for_approval', 'write_pdf', 'check_docs_drift', 'check_chapter_budgets', 'export_book', 'lesson_slides', 'check_pass_rates', 'fill_about_from_resume', 'review_resume', 'tailor_to_posting', 'start_role', 'role_status', 'stop_role', 'check_continuity', 'search_offline_library', 'library_search', 'github_list', 'read_tool_output'];
  it('sends none of them for a poem or a thank-you', () => {
    expect(relevantTools('write me a poem about the sea', TOOLS)).toEqual(['github_list', 'read_tool_output']);
    expect(relevantTools('thanks, that was helpful', TOOLS)).toEqual(['github_list', 'read_tool_output']);
  });
  it('keeps the browser tools for a website task and the document tools for a book or resume task', () => {
    const browse = relevantTools('Open example.com and click Learn more', TOOLS);
    expect(browse).toEqual(expect.arrayContaining(['browse_open', 'browse_click', 'browse_read']));
    expect(browse).not.toContain('review_resume');
    const book = relevantTools('Export the book as a pdf and check chapter budgets', TOOLS);
    expect(book).toEqual(expect.arrayContaining(['export_book', 'check_chapter_budgets', 'write_pdf']));
    const role = relevantTools('Start a role to work through this task list', TOOLS);
    expect(role).toContain('start_role');
    expect(role).not.toContain('review_resume');
  });
  it('does not send the date tool, calculator or image search on everyday words or bare digits', () => {
    expect(relevantTools('I am going to the park with 2 friends', ['get_current_datetime', 'calculator', 'find_image'])).toEqual([]);
    expect(relevantTools('explain how does a car engine work', ['find_image'])).toEqual([]);
    expect(relevantTools('what is 15% of 240', ['calculator'])).toEqual(['calculator']);
    expect(relevantTools('what time is it', ['get_current_datetime'])).toEqual(['get_current_datetime']);
  });
  it('forceKeep keeps Agent mode tools even when the message does not name them, and still trims the rest', () => {
    const STORM = 'Tell me about the bad storms hitting soon. Please search the Internet to check.';
    const picked = relevantTools(STORM, ['web_search', 'random_number', 'roll_dice', 'browse_open', 'browse_click'], { forceKeep: ['browse_open', 'browse_click'] });
    expect(picked).toEqual(expect.arrayContaining(['web_search', 'browse_open', 'browse_click']));
    expect(picked).not.toContain('random_number');
    expect(picked).not.toContain('roll_dice');
  });
  it('does not carry over a specialist the person declined or a "no other agent fits" answer', () => {
    const turn = [
      { role: 'assistant', toolCalls: [{ id: 'c1', name: 'ask_specialist' }, { id: 'c2', name: 'ask_specialist' }] },
      { role: 'tool', toolCallId: 'c1', content: 'The user did not want to ask Home Chef.' },
      { role: 'tool', toolCallId: 'c2', content: 'No other agent fits this request.' },
    ];
    expect(toolsUsedInChat(turn)).toEqual([]);
  });
});
