/**
 * The email chat tool: list and read messages, save a reply draft linked to the original, send only through the
 * desktop host, and always ask the person before a send. The desktop bridge is faked at the host boundary.
 */
import { runMailTool } from '../../../src/mail/mailTool';
import { useMailDrafts } from '../../../src/mail/mailDrafts';
import { classifyTool, needsApproval } from '../../../src/services/tools/toolPolicy';
import { MAIL_TOOL_SPECS } from '../../../src/mail/mailTool';
import { AGENT_MODE_WEB_TOOL_IDS, agentModeToolsFor, agentModeSummary } from '../../../src/assistant/agentModeCopy';
import { AGENT_MODE_TOOL_IDS } from '../../../src/services/tools/chatTools';
import { relevantTools } from '../../../src/services/tools/relevantTools';

const original = {
  uid: 12, from: 'Sam Lee <sam@example.com>', to: 'me@example.com', subject: 'Invoice question', date: 'Mon, 1 Dec 2026 09:00:00 +0000',
  text: 'Can you send the invoice for November?', messageId: '<orig@example.com>', references: '<older@example.com>',
};

function fakeHost(overrides: Record<string, (req: any) => any> = {}) {
  const calls: Array<{ name: string; req: any }> = [];
  const ext = jest.fn(async (name: string, req: any = {}) => {
    calls.push({ name, req });
    if (overrides[name]) return overrides[name](req);
    if (name === 'mail:status') return { configured: true, hasPassword: true, account: { address: 'me@example.com', imapHost: 'imap.gmail.com', smtpHost: 'smtp.gmail.com' } };
    if (name === 'mail:list') return { messages: [{ uid: 12, from: original.from, subject: original.subject, date: original.date, unread: true }] };
    if (name === 'mail:read') return original;
    if (name === 'mail:send') return { ok: true, to: ['sam@example.com'], cc: [] };
    return { ok: true };
  });
  (globalThis as any).atlasHost = { ext, shell: { run: jest.fn() } };
  return { ext, calls };
}

beforeEach(() => { useMailDrafts.setState({ drafts: [] }); delete (globalThis as any).atlasHost; });
afterEach(() => { delete (globalThis as any).atlasHost; });

describe('email tool', () => {
  it('lists the inbox and reads a message in full', async () => {
    const { calls } = fakeHost();
    const list = await runMailTool({ action: 'list', query: 'invoice' });
    expect(list).toContain('Message 12 (unread)');
    expect(list).toContain('Sam Lee <sam@example.com>');
    expect(calls[1]).toEqual({ name: 'mail:list', req: { query: 'invoice', unreadOnly: false } });
    const read = await runMailTool({ action: 'read', uid: 12 });
    expect(read).toContain('Subject: Invoice question');
    expect(read).toContain('Can you send the invoice for November?');
    expect(read).toContain('replyToUid 12');
  });

  it('keeps the inbox list limit inside the promised 1 to 25 range', async () => {
    const { calls } = fakeHost();
    await runMailTool({ action: 'list', limit: 100 });
    expect(calls[1].req.limit).toBe(25);
    await runMailTool({ action: 'list', limit: 0 });
    expect(calls[3].req).not.toHaveProperty('limit');
  });

  it('saves a reply draft with the original address, Re: subject and thread links', async () => {
    const { calls } = fakeHost();
    const said = await runMailTool({ action: 'draft', replyToUid: 12, body: 'Yes, sending it today.' });
    expect(said).toContain('Draft saved');
    const draft = useMailDrafts.getState().drafts[0];
    expect(draft).toMatchObject({
      to: 'sam@example.com', subject: 'Re: Invoice question', body: 'Yes, sending it today.',
      inReplyTo: '<orig@example.com>', references: '<older@example.com> <orig@example.com>',
    });
    expect(calls.some((c) => c.name === 'mail:send')).toBe(false);
    const listed = await runMailTool({ action: 'drafts' });
    expect(listed).toContain(draft.id);
  });

  it('sends a saved draft through the host and removes it after success', async () => {
    const { calls } = fakeHost();
    await runMailTool({ action: 'draft', replyToUid: 12, body: 'Yes, sending it today.' });
    const draft = useMailDrafts.getState().drafts[0];
    const said = await runMailTool({ action: 'send', draftId: draft.id });
    expect(said).toContain('Sent "Re: Invoice question" to sam@example.com');
    expect(calls.find((c) => c.name === 'mail:send')?.req).toMatchObject({ to: 'sam@example.com', subject: 'Re: Invoice question', inReplyTo: '<orig@example.com>' });
    expect(useMailDrafts.getState().drafts).toHaveLength(0);
  });

  it('keeps a draft when sending fails', async () => {
    fakeHost({ 'mail:send': () => { throw new Error('mail server refused'); } });
    await runMailTool({ action: 'draft', to: 'sam@example.com', subject: 'Hi', body: 'Hello' });
    const draft = useMailDrafts.getState().drafts[0];
    await expect(runMailTool({ action: 'send', draftId: draft.id })).rejects.toThrow(/refused/);
    expect(useMailDrafts.getState().drafts).toHaveLength(1);
  });

  it('asks for an account when none is connected and works nowhere else', async () => {
    fakeHost({ 'mail:status': () => ({ configured: false }) });
    const missing = await runMailTool({ action: 'list' });
    expect(missing).toMatch(/No email account is connected/);
    expect(missing).toContain('screen_look');
    expect(missing).toContain('screen_launch');
    delete (globalThis as any).atlasHost;
    expect(await runMailTool({ action: 'list' })).toMatch(/Windows app/);
  });

  it('handles status, test and discard', async () => {
    fakeHost({ 'mail:test': () => ({ ok: true, messages: 5, unseen: 2 }) });
    expect(await runMailTool({ action: 'status' })).toContain('me@example.com');
    expect(await runMailTool({ action: 'test' })).toBe('Connected to me@example.com. INBOX has 5 messages, 2 unread.');
    await runMailTool({ action: 'draft', to: 'sam@example.com', subject: 'Hi', body: 'Hello' });
    const id = useMailDrafts.getState().drafts[0].id;
    expect(await runMailTool({ action: 'discard', draftId: id })).toBe('Draft discarded.');
    expect(useMailDrafts.getState().drafts).toHaveLength(0);
  });
});

describe('email tool wiring and approvals', () => {
  it('sending asks the person first, while reading, listing and drafting do not', () => {
    expect(classifyTool('email', { action: 'send' })).toBe('send');
    expect(needsApproval(classifyTool('email', { action: 'send' }))).toBe(true);
    expect(classifyTool('email', { action: 'draft' })).toBe('edit');
    expect(needsApproval(classifyTool('email', { action: 'draft' }))).toBe(false);
    expect(classifyTool('email', { action: 'list' })).toBe('network');
    expect(needsApproval(classifyTool('email', { action: 'read' }))).toBe(false);
    expect(MAIL_TOOL_SPECS[0]).toMatchObject({ id: 'email', windowsOnly: true });
  });

  it('is offered in the Windows app only, and the Windows copy names email', () => {
    expect(AGENT_MODE_TOOL_IDS).toContain('email');
    expect(AGENT_MODE_WEB_TOOL_IDS).not.toContain('email');
    const host = globalThis as { atlasHost?: unknown };
    host.atlasHost = { ext: async () => ({}), shell: { run: jest.fn() } };
    try {
      expect(agentModeToolsFor(['email', 'web_search'], 'windows')).toEqual(['email', 'web_search']);
    } finally {
      delete host.atlasHost;
    }
    expect(agentModeToolsFor(['email', 'web_search'], 'android')).toEqual(['web_search']);
    expect(agentModeSummary('windows')).toMatch(/email/i);
    const picked = relevantTools('check my inbox and reply to Sam', ['email', 'calculator', 'web_search']);
    expect(picked).toContain('email');
    expect(picked).not.toContain('calculator');
  });

  it('finds client and job leads from a plain request and classifies search as a free lookup', () => {
    expect(classifyTool('find_leads', { action: 'search' })).toBe('network');
    expect(classifyTool('find_leads', { action: 'save' })).toBe('write');
    const picked = relevantTools('find clients on reddit and facebook', ['find_leads', 'calculator', 'run_shell']);
    expect(picked).toContain('find_leads');
  });
});
