/** Deterministic Agent Mode preflight and managed plan rules (candidate audit L04). */
import { Share } from 'react-native';
import { agentConsentMessage, managedPlanNote, preflightAgentRequest, preflightGoalArgs } from '../../../src/goals/agentPreflight';
import { openAndroidShareHandoff, prepareShareHandoff, requestsAndroidAppControl, withHandoffContent } from '../../../src/goals/agentHandoff';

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

  it('keeps Android installed-app control blocked even when stale screen tools are offered', () => {
    const preflight = preflightAgentRequest({
      ...base,
      platform: 'android',
      enabledTools: ['screen_look', 'screen_click', 'web_search', 'goal'],
      text: 'Open another installed app and tap the settings button.',
    });
    expect(preflight.blocker).toContain('Android cannot control other installed apps');
    expect(preflight.blocker).toMatch(/AccessibilityService|fake taps/);
    expect(preflight.shouldManage).toBe(false);
    expect(preflight.plan).toEqual([]);
    expect(preflight.handoff).not.toBeNull();
    expect(preflight.handoff).toMatchObject({
      kind: 'android-share-sheet',
      requiresUserConfirmation: true,
      opensAutomatically: false,
    });
  });

  it('explains the Android limit and offers a share intent when asked to send chat in another app', () => {
    const preflight = preflightAgentRequest({ ...base, platform: 'android', text: 'Send this chat message to WhatsApp. "See you at 4"' });
    expect(preflight.blocker).toContain('Android cannot control other installed apps');
    expect(preflight.blocker).toMatch(/share sheet/);
    expect(preflight.blocker).toMatch(/Nothing is sent until you confirm/);
    expect(preflight.shouldManage).toBe(false);
    expect(preflight.handoff).toMatchObject({
      kind: 'android-share-sheet',
      label: 'Share in WhatsApp',
      targetApp: 'WhatsApp',
      text: 'See you at 4',
      ready: true,
      requiresUserConfirmation: true,
      opensAutomatically: false,
    });
    expect(preflight.handoff?.note).toMatch(/Nothing is sent until you confirm/);
    const elsewhere = preflightAgentRequest({ ...base, platform: 'android', text: 'Send chat in another app' });
    expect(elsewhere.handoff).toMatchObject({ kind: 'android-share-sheet', ready: false, opensAutomatically: false });
    expect(elsewhere.handoff?.note).toMatch(/Nothing is sent until you confirm/);
  });

  it('does not offer or block on a generic same-app share request or another platform', () => {
    expect(requestsAndroidAppControl('Share this report with my team')).toBe(false);
    expect(requestsAndroidAppControl('Open example.com and click Learn more')).toBe(false);
    expect(requestsAndroidAppControl('Send an email to my client')).toBe(false);
    expect(requestsAndroidAppControl('Send a message on Signal')).toBe(true);
    const windows = preflightAgentRequest({ ...base, platform: 'windows', text: 'Send a message on Signal' });
    expect(windows.handoff).toBeNull();
    expect(windows.blocker).toBeNull();
  });

  it('opens the share sheet only on demand and never claims a message was sent', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction } as never);
    try {
      const empty = prepareShareHandoff({ targetApp: 'Signal' });
      expect(empty.ready).toBe(false);
      const none = await openAndroidShareHandoff(empty);
      expect(none.status).toBe('needs-content');
      expect(share).not.toHaveBeenCalled();

      const prepared = withHandoffContent(empty, 'Hello from Atlantis');
      expect(prepared.ready).toBe(true);
      const opened = await openAndroidShareHandoff(prepared);
      expect(share).toHaveBeenCalledWith({ title: 'Share to Signal', message: 'Hello from Atlantis' });
      expect(opened.status).toBe('opened');
      expect(opened.message).toMatch(/Nothing is sent until you confirm/);
      expect(opened.message).not.toMatch(/\bsent successfully\b/i);

      share.mockResolvedValueOnce({ action: Share.dismissedAction } as never);
      const dismissed = await openAndroidShareHandoff(prepared);
      expect(dismissed.status).toBe('dismissed');
      expect(dismissed.message).toMatch(/Nothing was sent/);
    } finally {
      share.mockRestore();
    }
  });
});
