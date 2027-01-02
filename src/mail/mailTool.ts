/**
 * The email tool for the Windows app: reads the person's inbox through IMAP, shows a message in full so the model can
 * summarize or answer it, keeps drafts on the device, and sends through SMTP only after the app asks the person.
 * The account and app password live in the desktop app's encrypted secrets store; this file never sees the password.
 */
import type { ToolDefinition } from '../services/tools/types';
import { callDesktop, desktopExtrasAvailable } from '../windowsHost/host';
import { useMailDrafts } from './mailDrafts';

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const NOT_CONNECTED = 'No email account is connected yet. Open Coding rules, then Email account: choose your provider (Gmail, Outlook, Yahoo, iCloud or custom), add your full address and an app password, save and press Test connection. For Gmail, turn on two-step verification and make an app password in your Google Account. If the person cannot connect a mailbox now, use screen_look and screen_launch with screen control on to open their email app, read what is on the screen, and say that is how you read it.';
const NOT_WINDOWS = 'Reading and sending email only works in the Windows app. On this device, use draft_message to open your mail app with a draft.';

interface MailStatus { configured: boolean; hasPassword?: boolean; account?: { address: string; imapHost: string; smtpHost: string } }
interface MailSummary { uid: number; from: string; subject: string; date: string; unread: boolean }
interface MailMessage { uid: number; from: string; to: string; cc?: string; subject: string; date: string; text: string; messageId?: string; references?: string; truncated?: boolean }

const addressOf = (from: string): string => {
  const m = /<([^<>\s]+@[^<>\s]+)>/.exec(from || '') || /([^\s<>"',;:]+@[^\s<>"',;:]+)/.exec(from || '');
  return m ? m[1].trim() : '';
};
const refOf = (value?: string): string => (/<[^<>\s]+>/.exec(value || '') || [''])[0];
const refsOf = (value?: string): string => (String(value || '').match(/<[^<>\s]+>/g) || []).join(' ');
const replySubject = (subject: string): string => (/^re:/i.test(subject || '') ? subject : `Re: ${subject && subject !== '(no subject)' ? subject : 'your message'}`);

async function configured(): Promise<MailStatus | string> {
  const status = await callDesktop<MailStatus>('mail:status');
  if (!status?.configured || !status.hasPassword) return NOT_CONNECTED;
  return status;
}

function formatList(messages: MailSummary[], unreadOnly: boolean): string {
  if (!messages.length) return unreadOnly ? 'No unread messages matched in the inbox.' : 'No messages matched in the inbox.';
  const lines = messages.map((m, i) => `${i + 1}. Message ${m.uid} (${m.unread ? 'unread' : 'read'}) - ${m.date || 'no date'}\n   From: ${m.from || 'unknown'}\n   Subject: ${m.subject}`);
  return `Inbox messages (newest first):\n${lines.join('\n')}\n\nUse action read with uid to read one in full. Reading here does not mark messages as read.`;
}

async function listAction(args: Record<string, unknown>): Promise<string> {
  const status = await configured();
  if (typeof status === 'string') return status;
  const rawLimit = Number(args.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(25, Math.max(1, Math.floor(rawLimit))) : undefined;
  const reply = await callDesktop<{ messages: MailSummary[] }>('mail:list', {
    query: str(args.query), unreadOnly: args.unreadOnly === true || args.unreadOnly === 'true',
    ...(limit !== undefined ? { limit } : {}),
  });
  return formatList(reply.messages || [], args.unreadOnly === true || args.unreadOnly === 'true');
}

async function readAction(args: Record<string, unknown>): Promise<string> {
  const status = await configured();
  if (typeof status === 'string') return status;
  const uid = Number(args.uid);
  if (!Number.isInteger(uid) || uid <= 0) throw new Error('Missing the message number (uid) from the inbox list.');
  const m = await callDesktop<MailMessage>('mail:read', { uid });
  const head = [
    `Message ${m.uid}`, `From: ${m.from || 'unknown'}`, `To: ${m.to || 'unknown'}`,
    ...(m.cc ? [`Cc: ${m.cc}`] : []), `Date: ${m.date || 'unknown'}`, `Subject: ${m.subject}`, '',
  ].join('\n');
  return `${head}${m.text || '(This message has no readable text.)'}\n\nTo answer it, call email with action draft (or send) and replyToUid ${m.uid}: give the body you wrote. The tool fills in the address, the "Re:" subject and the reply links. Sending always asks the person first.`;
}

interface DraftFields { to: string; cc?: string; subject: string; body: string; inReplyTo?: string; references?: string }

async function draftFromArgs(args: Record<string, unknown>): Promise<DraftFields> {
  const body = str(args.body);
  if (!body) throw new Error('Write the email body first.');
  const replyUid = args.replyToUid;
  if (replyUid !== undefined && replyUid !== null && replyUid !== '') {
    const orig = await callDesktop<MailMessage>('mail:read', { uid: Number(replyUid) });
    const to = str(args.to) || addressOf(orig.from);
    if (!to) throw new Error('Could not find the sender address of the message to reply to. Give the to address.');
    const inReplyTo = refOf(orig.messageId);
    const references = [refsOf(orig.references), inReplyTo].filter(Boolean).join(' ');
    return {
      to, ...(str(args.cc) ? { cc: str(args.cc) } : {}), subject: str(args.subject) || replySubject(orig.subject), body,
      ...(inReplyTo ? { inReplyTo } : {}), ...(references ? { references } : {}),
    };
  }
  const to = str(args.to);
  if (!to) throw new Error('Give the address to send to (to), or replyToUid to answer a message.');
  const subject = str(args.subject);
  if (!subject) throw new Error('Give the email a subject.');
  return { to, ...(str(args.cc) ? { cc: str(args.cc) } : {}), subject, body };
}

async function draftAction(args: Record<string, unknown>): Promise<string> {
  const fields = await draftFromArgs(args);
  const draft = useMailDrafts.getState().save(fields);
  return `Draft saved (draftId ${draft.id}).\nTo: ${draft.to}\n${draft.cc ? `Cc: ${draft.cc}\n` : ''}Subject: ${draft.subject}\n\n${draft.body}\n\nShow the draft to the person. Send it only after they say yes: call email with action send and draftId ${draft.id}.`;
}

async function sendAction(args: Record<string, unknown>): Promise<string> {
  const status = await configured();
  if (typeof status === 'string') return status;
  const draftId = str(args.draftId);
  let fields: DraftFields;
  if (draftId) {
    const draft = useMailDrafts.getState().get(draftId);
    if (!draft) throw new Error(`No saved draft matches ${draftId}. Use action drafts to see saved drafts.`);
    fields = draft;
  } else {
    fields = await draftFromArgs(args);
  }
  const reply = await callDesktop<{ ok: boolean; to?: string[]; cc?: string[] }>('mail:send', { ...fields });
  if (draftId) useMailDrafts.getState().remove(draftId);
  const sentTo = [...(reply.to || []), ...(reply.cc || [])].join(', ') || fields.to;
  return `Sent "${fields.subject}" to ${sentTo}. ${fields.inReplyTo ? 'It is linked as a reply in the same email thread.' : ''}`.trim();
}

/** Runs one email tool action. */
export async function runMailTool(args: Record<string, unknown>): Promise<string> {
  if (!desktopExtrasAvailable()) return NOT_WINDOWS;
  const action = str(args.action) || 'status';
  if (action === 'status') {
    const status = await configured();
    if (typeof status === 'string') return status;
    return `Email account connected: ${status.account?.address}. Incoming: ${status.account?.imapHost}. Outgoing: ${status.account?.smtpHost}. Use action test to check the sign-in and inbox.`;
  }
  if (action === 'test') {
    const status = await configured();
    if (typeof status === 'string') return status;
    const result = await callDesktop<{ ok: boolean; messages?: number; unseen?: number }>('mail:test');
    return `Connected to ${status.account?.address}. INBOX has ${result.messages ?? 0} messages, ${result.unseen ?? 0} unread.`;
  }
  if (action === 'list') return listAction(args);
  if (action === 'read') return readAction(args);
  if (action === 'draft') return draftAction(args);
  if (action === 'drafts') {
    const drafts = useMailDrafts.getState().drafts;
    if (!drafts.length) return 'No saved drafts.';
    return drafts.map((d, i) => `${i + 1}. Draft ${d.id}: "${d.subject}" to ${d.to}`).join('\n');
  }
  if (action === 'discard') {
    const id = str(args.draftId);
    if (!id) throw new Error('Give the draftId to discard.');
    useMailDrafts.getState().remove(id);
    return 'Draft discarded.';
  }
  if (action === 'send') return sendAction(args);
  throw new Error(`Unknown action: ${action}`);
}

export const MAIL_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'email', name: 'email', displayName: 'Email', icon: 'mail', windowsOnly: true,
    description: 'Read and send the person\'s own email on this Windows PC through their mail account (Gmail, Outlook, Yahoo, iCloud or any IMAP/SMTP server with an app password, set under Coding rules, Email account). Actions: status (is an account connected), test (check the sign-in and inbox counts), list (recent inbox messages: from, subject, date, unread; optional query and unreadOnly), read (uid from list: full message text so you can summarize it or answer it), draft (write an email to to, subject, body, or reply to a message with replyToUid and body; saved on the device and shown, nothing sent), drafts (list saved drafts), send (draftId from draft, or to, subject, body, or replyToUid and body; always asks the person first), discard (draftId). Reading does not mark messages as read. Use list then read to check and summarize email, and replyToUid with draft then send after the person says yes. Never invent message content or addresses: quote only what list and read return. Never send without the person\'s clear yes.',
    parameters: {
      action: { type: 'string', description: 'status, test, list, read, draft, drafts, send or discard (default status)', enum: ['status', 'test', 'list', 'read', 'draft', 'drafts', 'send', 'discard'] },
      uid: { type: 'number', description: 'The message number from list, for read' },
      query: { type: 'string', description: 'Words to match in the sender or subject (list, optional)' },
      limit: { type: 'number', description: 'How many messages to list, 1 to 25 (default 10)' },
      unreadOnly: { type: 'boolean', description: 'List only unread messages (optional)' },
      replyToUid: { type: 'number', description: 'The message number to reply to; fills the address, "Re:" subject and thread links' },
      to: { type: 'string', description: 'Recipient address, or several separated by commas' },
      cc: { type: 'string', description: 'Copy address, or several separated by commas (optional)' },
      subject: { type: 'string', description: 'Subject line' },
      body: { type: 'string', description: 'The full message text' },
      draftId: { type: 'string', description: 'The id of a saved draft, for send or discard' },
    },
  },
];
