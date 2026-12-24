/** Deterministic Agent Mode preflight and managed plan rules (candidate audit L04). */
import { agentConsentMessage, managedPlanNote, preflightAgentRequest, preflightGoalArgs } from '../../../src/goals/agentPreflight';

const base = {
  agentMode: true,
  enabledTools: ['goal', 'web_search', 'read_url', 'manage_document', 'deep_research', 'browse_open', 'browse_click', 'browse_type', 'email'],
  platform: 'windows',
  remote: true,
};

describe('Agent Mode preflight', () => {
  it('keeps a one-step question on the ordinary loop without a plan or goal', () => {
    const preflight = preflightAgentRequest({ ...base, text: 'What is the capital of France?' });
    expect(preflight.shouldManage).toBe(false);
    expect(preflight.plan).toEqual([]);
    expect(preflight.blocker).toBeNull();
  });

  it('does not manage requests when Agent Mode is off or a goal already exists', () => {
    const text = 'Search for three sources, compare them, write a report and save it as a document.';
    expect(preflightAgentRequest({ ...base, agentMode: false, text }).shouldManage).toBe(false);
    expect(preflightAgentRequest({ ...base, hasGoal: true, text }).shouldManage).toBe(false);
  });

  it('prepares a reviewable managed plan for a clear multi-step Agent Mode task', () => {
    const preflight = preflightAgentRequest({
      ...base,
      text: 'Research three reliable sources, compare their claims, write a short report and save it as a document.',
    });
    expect(preflight.shouldManage).toBe(true);
    expect(preflight.intent).toBe('research');
    expect(preflight.plan.length).toBeGreaterThanOrEqual(3);
    expect(preflight.plan.join(' ')).toMatch(/sources|report|write/i);
    expect(preflight.sideEffectRequested).toBe(false);
    expect(preflightGoalArgs(preflight)).toMatchObject({ action: 'set', managed: true, maxRounds: 12, maxToolCalls: 30 });
    expect(managedPlanNote(preflight)).toContain('MANAGED AGENT RUN');
    expect(managedPlanNote(preflight)).toContain('goal tool');
  });

  it('uses a smaller default budget for a local model and keeps list steps in order', () => {
    const preflight = preflightAgentRequest({
      ...base, remote: false, text: '1. Read the statement\n2. Extract the totals\n3. Save a CSV report',
    });
    expect(preflight.shouldManage).toBe(true);
    expect(preflight.plan).toEqual(['Read the statement', 'Extract the totals', 'Save a CSV report']);
    expect(preflightGoalArgs(preflight)).toMatchObject({ maxRounds: 6, maxToolCalls: 14 });
  });

  it('records explicit background and costly requests as needing consent', () => {
    const plain = preflightAgentRequest({ ...base, text: 'Read the file and summarize it.' });
    expect(plain.backgroundRequested).toBe(false);
    expect(plain.costlyRequested).toBe(false);
    expect(plain.requiresConsent).toBe(false);
    expect(plain.consentNeeded).toBe(false);

    const asked = preflightAgentRequest({ ...base, text: 'Run this overnight in the background and use the paid cloud model as long as it takes.' });
    expect(asked.backgroundRequested).toBe(true);
    expect(asked.costlyRequested).toBe(true);
    expect(asked.requiresConsent).toBe(true);
    expect(asked.consentNeeded).toBe(true);
    expect(asked.blocker).toContain('No work has started');
    expect(asked.shouldManage).toBe(false);
  });

  it('prepares the managed plan only after the person approves background or costly work', () => {
    const text = 'Run this overnight in the background, then compare the sources, write a report and save it as a document.';
    const asked = preflightAgentRequest({ ...base, text });
    expect(asked.requiresConsent).toBe(true);
    expect(asked.consentNeeded).toBe(true);
    expect(asked.shouldManage).toBe(false);
    expect(asked.blocker).toContain('Planned steps:');
    expect(asked.blocker).toContain('No work has started');
    const message = agentConsentMessage(asked);
    expect(message).toMatch(/background/);
    expect(message).toMatch(/No work has started/);

    const approved = preflightAgentRequest({ ...base, text, consentApproved: true });
    expect(approved.requiresConsent).toBe(true);
    expect(approved.consentNeeded).toBe(false);
    expect(approved.blocker).toBeNull();
    expect(approved.shouldManage).toBe(true);
    expect(approved.plan.length).toBeGreaterThanOrEqual(1);
  });

  it('returns one plain blocker and remedy when a needed capability is missing', () => {
    const email = preflightAgentRequest({ ...base, enabledTools: ['web_search', 'goal'], text: 'Send an email to my client with the invoice.' });
    expect(email.blocker).toContain('connected mailbox');
    expect(email.shouldManage).toBe(false);

    const draft = preflightAgentRequest({ ...base, enabledTools: ['draft_message', 'goal'], text: 'Write an email draft to my client.' });
    expect(draft.blocker).toBeNull();

    const browser = preflightAgentRequest({ ...base, platform: 'web', enabledTools: ['web_search', 'read_url', 'goal'], text: 'Open the website and click the Buy button.' });
    expect(browser.blocker).toContain('web build');

    const androidApp = preflightAgentRequest({ ...base, platform: 'android', enabledTools: ['web_search', 'goal'], text: 'Open another installed app and tap the settings button.' });
    expect(androidApp.blocker).toContain('Android cannot control other installed apps');

    const code = preflightAgentRequest({ ...base, enabledTools: ['web_search', 'goal'], text: 'Fix the bug in the repository and run the tests.' });
    expect(code.blocker).toContain('Coder agent');
  });

  it('allows a browser task when the browser tools are offered', () => {
    const browser = preflightAgentRequest({ ...base, platform: 'android', text: 'Open example.com and click Learn more.' });
    expect(browser.blocker).toBeNull();
    expect(browser.intent).toBe('browser');
  });
});
