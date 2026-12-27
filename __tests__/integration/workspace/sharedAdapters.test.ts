import {
  canPauseTask, canRetryTask, canTransition, contextsAgree, describeTaskStatus, isActive, isTerminal,
  mapTaskStatus, nextTaskStatus, outcomesAgree, routeSharedModel, sharedAgentContext, sharedOpenAIToolSchema,
  sharedOutcomeFromResult, sharedPermission, sharedTask, sharedToolParameters,
  type EffectiveContextLike, type ExecutionPath, type SharedPermissionRequest,
} from '../../../src/services/shared';

const PATHS: ExecutionPath[] = ['chat', 'team', 'role', 'schedule'];

describe('shared permission adapter (H30)', () => {
  it('gives a read tool the same answer on every path', () => {
    const decisions = PATHS.map((path) => sharedPermission({ tool: 'read_file', args: { path: 'a.txt' }, path }));
    for (const d of decisions) {
      expect(d).toMatchObject({ allowed: true, needsApproval: false, approval: 'not-needed', risk: 'read' });
      expect(d.reason).toContain('runs without approval');
    }
  });

  it('applies the shared risk policy to a send tool on chat, team, role action and scheduled paths', () => {
    const chat = sharedPermission({ tool: 'browse_click', args: { id: 2 }, path: 'chat' });
    const team = sharedPermission({ tool: 'browse_click', args: { id: 2 }, path: 'team', allowedTools: ['browse_click'] });
    const actionRole = sharedPermission({ tool: 'browse_click', args: { id: 2 }, path: 'role', roleMode: 'action', allowedTools: ['browse_click'] });
    const scheduled = sharedPermission({ tool: 'browse_click', args: { id: 2 }, path: 'schedule', allowedTools: ['browse_click'] });
    for (const d of [chat, team, actionRole, scheduled]) {
      expect(d).toMatchObject({ allowed: true, needsApproval: true, approval: 'person', risk: 'send' });
    }
    expect(chat.risk).toBe(team.risk);
    expect(chat.reason).toBe(team.reason);
  });

  it('keeps read-only roles safe and lets action roles change things only with approval', () => {
    const readOnly = sharedPermission({ tool: 'write_file', args: { path: 'notes.txt' }, path: 'role', allowedTools: ['write_file'] });
    expect(readOnly).toMatchObject({ allowed: false, needsApproval: false, approval: 'denied', risk: 'edit' });
    expect(readOnly.reason).toContain('read-only');

    const defaultRole = sharedPermission({ tool: 'run_shell', args: { command: 'ls' }, path: 'role' });
    expect(defaultRole.allowed).toBe(false);
    expect(defaultRole.reason).toContain('read-only');

    const actionEdit = sharedPermission({ tool: 'write_file', args: { path: 'notes.txt' }, path: 'role', roleMode: 'action', allowedTools: ['write_file'] });
    expect(actionEdit).toMatchObject({ allowed: true, needsApproval: true, approval: 'person', risk: 'edit' });

    const actionApproved = sharedPermission({ tool: 'write_file', path: 'role', roleMode: 'action', allowedTools: ['write_file'], preApproved: true });
    expect(actionApproved).toMatchObject({ allowed: true, needsApproval: false, approval: 'person' });
    expect(actionApproved.reason).toContain('saved approval');
  });

  it('keeps read-only roles to read tools and lets scheduled coding edits run unattended', () => {
    const network = sharedPermission({ tool: 'web_search', args: { query: 'vat' }, path: 'role', roleMode: 'read-only', allowedTools: ['web_search'] });
    expect(network).toMatchObject({ allowed: false, approval: 'denied', risk: 'network' });
    expect(network.reason).toContain('read-only');

    const coding = sharedPermission({ tool: 'coding_task', args: { task: 'Add a helper' }, path: 'schedule', unattended: true });
    expect(coding).toMatchObject({ allowed: true, needsApproval: false, risk: 'edit' });
  });

  it('enforces scope lists and unattended runs in the same way', () => {
    const outside = sharedPermission({ tool: 'write_file', path: 'team', allowedTools: ['read_file'] });
    expect(outside).toMatchObject({ allowed: false, approval: 'denied', risk: 'edit' });
    expect(outside.reason).toContain('not in the scope');

    const unattended = sharedPermission({ tool: 'run_shell', args: { command: 'rm -rf' }, path: 'schedule', unattended: true });
    expect(unattended).toMatchObject({ allowed: false, needsApproval: true, approval: 'denied', risk: 'execute' });
    expect(unattended.reason).toContain('no one is present');

    const granted = sharedPermission({ tool: 'run_shell', args: { command: 'npm test' }, path: 'schedule', unattended: true, preApproved: true });
    expect(granted).toMatchObject({ allowed: true, needsApproval: false, approval: 'person' });

    const request: SharedPermissionRequest = { tool: 'manage_document', args: { action: 'read' }, path: 'chat' };
    expect(sharedPermission(request).risk).toBe('read');
    expect(sharedPermission({ ...request, args: { action: 'write' } }).risk).toBe('write');
  });
});

describe('shared tool outcome adapter (H30)', () => {
  it('reports the same outcome for the same result from every path', () => {
    const shapes = PATHS.map((path) => path === 'chat'
      ? sharedOutcomeFromResult('read_file', { content: 'Invoice 42', durationMs: 12 })
      : sharedOutcomeFromResult('read_file', { name: 'read_file', content: 'Invoice 42' }));
    for (const outcome of shapes) {
      expect(outcome).toMatchObject({ tool: 'read_file', status: 'ok', ok: true, refused: false, content: 'Invoice 42', modelText: 'Invoice 42' });
      expect(outcomesAgree(shapes[0], outcome)).toBe(true);
    }
  });

  it('separates refusals, failures and empty results with honest model text', () => {
    const refused = sharedOutcomeFromResult('send_email', { content: '', error: 'The person did not allow the "send_email" tool, so it was not run.' });
    expect(refused).toMatchObject({ status: 'refused', ok: false, refused: true });
    expect(refused.modelText).toContain('was refused');
    expect(refused.modelText).not.toContain('failed');

    const teamRefused = sharedOutcomeFromResult('run_shell', { content: '', error: 'The tool "run_shell" is not one of this member\'s tools.' });
    expect(teamRefused.status).toBe('refused');

    const failed = sharedOutcomeFromResult('web_search', { content: '', error: 'HTTP 503: service unavailable', durationMs: 40 });
    expect(failed).toMatchObject({ status: 'error', ok: false, refused: false, error: 'HTTP 503: service unavailable' });
    expect(failed.modelText).toContain('failed');
    expect(failed.modelText).toContain('do not assume it succeeded');

    const empty = sharedOutcomeFromResult('list_files', { content: '   ' });
    expect(empty).toMatchObject({ status: 'empty', ok: false, refused: false });
    expect(empty.modelText).toContain('returned no content');
  });
});

describe('shared task lifecycle adapter (H30)', () => {
  it('maps each path\'s status words onto one canonical status', () => {
    expect(mapTaskStatus('chat', 'thinking')).toBe('running');
    expect(mapTaskStatus('chat', 'awaiting_permission')).toBe('waiting_approval');
    expect(mapTaskStatus('team', 'awaiting_permission')).toBe('waiting_approval');
    expect(mapTaskStatus('role', 'awaiting_permission')).toBe('waiting_approval');
    expect(mapTaskStatus('schedule', 'pending_approval')).toBe('waiting_approval');
    expect(mapTaskStatus('chat', 'completed')).toBe('done');
    expect(mapTaskStatus('team', 'done')).toBe('done');
    expect(mapTaskStatus('role', 'error')).toBe('failed');
    expect(mapTaskStatus('schedule', 'missed')).toBe('blocked');
    expect(mapTaskStatus('chat', 'cancelled')).toBe('stopped');
    expect(mapTaskStatus('team', '')).toBe('queued');
    expect(mapTaskStatus('role', 'some_new_word')).toBe('blocked');
  });

  it('gives the same task fields and controls for the same state on every path', () => {
    const waiting = PATHS.map((path) => sharedTask({
      id: `${path}-1`, title: 'Prepare VAT return', path,
      rawStatus: path === 'schedule' ? 'pending_approval' : 'awaiting_permission', owner: 'books', updatedAt: 10, checkpoint: 'step-2',
    }));
    for (const task of waiting) {
      expect(task).toMatchObject({
        status: 'waiting_approval', statusLabel: 'Waiting for your permission', active: false, terminal: false,
        waitingOnPerson: true, canPause: true, canRetry: false, owner: 'books', updatedAt: 10, checkpoint: 'step-2',
      });
    }
    const running = PATHS.map((path) => sharedTask({ id: `${path}-2`, title: 'Run', path, rawStatus: 'running' }));
    expect(running.every((task) => task.active && !task.terminal && task.canPause && !task.canRetry)).toBe(true);

    expect(isActive('queued')).toBe(true);
    expect(isTerminal('done')).toBe(true);
    expect(isTerminal('paused')).toBe(false);
    expect(canPauseTask('waiting_approval')).toBe(true);
    expect(canPauseTask('done')).toBe(false);
    expect(canRetryTask('failed')).toBe(true);
    expect(canRetryTask('done')).toBe(false);
    expect(describeTaskStatus('blocked')).toBe('Blocked - needs attention');
  });

  it('follows one set of transitions after approval, denial, timeout, pause and retry', () => {
    expect(nextTaskStatus('running', 'complete')).toBe('done');
    expect(nextTaskStatus('queued', 'complete')).toBeNull();
    expect(nextTaskStatus('running', 'request_approval')).toBe('waiting_approval');
    expect(nextTaskStatus('waiting_approval', 'approve')).toBe('running');
    expect(nextTaskStatus('waiting_approval', 'deny')).toBe('stopped');
    expect(nextTaskStatus('waiting_approval', 'decision_timeout')).toBe('blocked');
    expect(nextTaskStatus('running', 'pause')).toBe('paused');
    expect(nextTaskStatus('paused', 'resume')).toBe('running');
    expect(nextTaskStatus('failed', 'retry')).toBe('queued');
    expect(nextTaskStatus('done', 'retry')).toBeNull();
    expect(nextTaskStatus('done', 'stop')).toBeNull();
    expect(canTransition('running', 'waiting_approval')).toBe(true);
    expect(canTransition('done', 'running')).toBe(false);
    expect(canTransition('blocked', 'queued')).toBe(true);
  });
});

describe('shared agent context, model routing and tool schema adapters (H30)', () => {
  const base: EffectiveContextLike = {
    chatId: 'chat-1', agentId: 'accountant', agent: { id: 'accountant', name: 'Accountant', modelId: 'qwen-7b' },
    agentSource: 'chat', projectId: 'books', projectKind: 'accounting', toolSource: 'agent',
    chatTools: null, agentTools: ['read_file', 'search_knowledge_base'], defaultTools: ['web_search'],
    safeMode: false, toolDenials: ['run_shell'], privateChat: false, privateMemory: false, memoryScope: 'normal',
    preferredModelId: 'qwen-7b', reasoning: ['Agent chosen for this chat.'],
  };

  it('builds one frozen context with the effective agent\'s tools, memory scope and model', () => {
    const ctx = sharedAgentContext(base);
    expect(ctx).toMatchObject({
      agentId: 'accountant', agentName: 'Accountant', agentSource: 'chat', projectId: 'books',
      toolSource: 'agent', tools: ['read_file', 'search_knowledge_base'], toolDenials: ['run_shell'],
      memoryScope: 'normal', privateMemory: false, preferredModelId: 'qwen-7b', safeMode: false,
    });
    expect(Object.isFrozen(ctx)).toBe(true);
    expect(Object.isFrozen(ctx.tools)).toBe(true);

    const chatToolsWin = sharedAgentContext({ ...base, toolSource: 'chat', chatTools: ['calculator'] });
    expect(chatToolsWin.tools).toEqual(['calculator']);
    const appDefaults = sharedAgentContext({ toolSource: 'app', agentId: null, agent: null, chatTools: null, agentTools: null, defaultTools: ['web_search'] });
    expect(appDefaults.tools).toEqual(['web_search']);
    expect(appDefaults.toolSource).toBe('app');
    const privateCtx = sharedAgentContext({ ...base, privateChat: true });
    expect(privateCtx.memoryScope).toBe('private');
    expect(privateCtx.privateMemory).toBe(true);
  });

  it('treats two paths with the same effective context as the same context', () => {
    const fromChat = sharedAgentContext(base);
    const fromTeam = sharedAgentContext({ ...base, chatId: 'team-chat', reasoning: ['Team member uses the same resolver.'] });
    expect(contextsAgree(fromChat, fromTeam)).toBe(true);
    const fromRole = sharedAgentContext({ ...base, agentTools: ['read_file'] });
    expect(contextsAgree(fromChat, fromRole)).toBe(false);
    const fromPrivate = sharedAgentContext({ ...base, privateMemory: undefined, memoryScope: 'private' });
    expect(contextsAgree(fromChat, fromPrivate)).toBe(false);
  });

  it('uses one model-route rule and states the fallback plainly', () => {
    const local = routeSharedModel({ preferredModelId: 'qwen-7b', localModelIds: ['qwen-7b'], remoteModelIds: [] });
    expect(local).toMatchObject({ modelId: 'qwen-7b', kind: 'preferred-local', fallback: false });
    const remote = routeSharedModel({ preferredModelId: 'gpt-x', localModelIds: [], remoteModelIds: ['gpt-x'] });
    expect(remote).toMatchObject({ modelId: 'gpt-x', kind: 'preferred-remote', fallback: false });
    const missing = routeSharedModel({ preferredModelId: 'gone', localModelIds: ['qwen-7b'], remoteModelIds: ['gpt-x'] });
    expect(missing).toMatchObject({ modelId: null, kind: 'fallback', fallback: true });
    expect(missing.reason).toContain('not available here');
    expect(routeSharedModel({})).toMatchObject({ modelId: null, kind: 'none', fallback: false });
  });

  it('builds nested tool schemas the same way for every path', () => {
    const tool = {
      type: 'function',
      id: 'ask_specialist', name: 'ask_specialist', displayName: 'Ask', icon: 'users', description: 'Ask a specialist',
      parameters: {
        question: { type: 'string', description: 'The question', required: true },
        sources: {
          type: 'array', description: 'Source excerpts',
          items: { type: 'object', description: 'One excerpt', properties: { title: { type: 'string', description: 'Title', required: true }, text: { type: 'string', description: 'Text', required: true } } },
        },
        mode: { type: 'string', description: 'Mode', enum: ['quick', 'research'] },
      },
    } as never;
    const parameters = sharedToolParameters(tool);
    expect(parameters.required).toEqual(['question']);
    expect(parameters.additionalProperties).toBe(false);
    expect(parameters.properties?.sources).toMatchObject({
      type: 'array',
      items: { type: 'object', properties: { title: { type: 'string' }, text: { type: 'string' } }, required: ['title', 'text'] },
    });
    expect(parameters.properties?.mode).toMatchObject({ type: 'string', enum: ['quick', 'research'] });
    const openAI = sharedOpenAIToolSchema(tool);
    expect(openAI).toMatchObject({ type: 'function', function: { name: 'ask_specialist', description: 'Ask a specialist', parameters } });
    PATHS.forEach(() => expect(sharedToolParameters(tool)).toEqual(parameters));
  });
});
