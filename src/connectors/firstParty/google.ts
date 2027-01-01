import { base64Decode, base64UrlEncode } from '../base64';
import { fetchJson, isUnknownRecord, optionalNumber, optionalText, requireText, withQuery } from '../http';
import { ConnectorError, requireConnectorScopes, type ConnectorActionContext, type ConnectorDefinition } from '../types';

const GMAIL_READ = 'https://www.googleapis.com/auth/gmail.readonly';
const GMAIL_SEND = 'https://www.googleapis.com/auth/gmail.send';
const DRIVE_READ = 'https://www.googleapis.com/auth/drive.readonly';
const CAL_READ = 'https://www.googleapis.com/auth/calendar.readonly';
const CAL_WRITE = 'https://www.googleapis.com/auth/calendar.events';
const PROVIDER = 'Google';

function gmailTextPart(payload: unknown): string {
  if (!isUnknownRecord(payload)) return '';
  if (typeof payload.body === 'string') return base64Decode(payload.body);
  const body = isUnknownRecord(payload.body) && typeof payload.body.data === 'string' ? base64Decode(payload.body.data) : '';
  const parts = Array.isArray(payload.parts) ? payload.parts : [];
  const plain = parts.map((part) => isUnknownRecord(part) && String(part.mimeType) === 'text/plain' ? gmailTextPart(part) : '').find(Boolean);
  return plain || body || parts.map(gmailTextPart).find(Boolean) || '';
}

function headerValue(payload: unknown, name: string): string {
  if (!isUnknownRecord(payload) || !Array.isArray(payload.headers)) return '';
  const header = payload.headers.find((item) => isUnknownRecord(item) && String(item.name).toLowerCase() === name.toLowerCase());
  return isUnknownRecord(header) && typeof header.value === 'string' ? header.value : '';
}

function safeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

async function gmailSearch(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, [GMAIL_READ]);
  const url = withQuery('https://gmail.googleapis.com/gmail/v1/users/me/messages', {
    q: optionalText(input, 'query'), maxResults: optionalNumber(input, 'maxResults') ?? 10,
  });
  const data = await fetchJson<{ messages?: Array<{ id?: string; threadId?: string }> }>(context, PROVIDER, url, { token: context.accessToken });
  return { messages: (data.messages ?? []).map((item) => ({ id: String(item.id ?? ''), threadId: String(item.threadId ?? '') })) };
}

async function gmailGetMessage(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, [GMAIL_READ]);
  const id = requireText(input, 'messageId', PROVIDER);
  const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`;
  const data = await fetchJson<Record<string, unknown>>(context, PROVIDER, url, { token: context.accessToken });
  const payload = data.payload;
  return {
    id: String(data.id ?? id), threadId: String(data.threadId ?? ''), subject: headerValue(payload, 'Subject'),
    from: headerValue(payload, 'From'), to: headerValue(payload, 'To'), snippet: String(data.snippet ?? ''),
    text: gmailTextPart(payload),
  };
}

async function gmailSend(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, [GMAIL_SEND]);
  const to = safeHeader(requireText(input, 'to', PROVIDER));
  const subject = safeHeader(requireText(input, 'subject', PROVIDER));
  const body = requireText(input, 'body', PROVIDER);
  const cc = optionalText(input, 'cc');
  const rawLines = [
    `To: ${to}`, ...(cc ? [`Cc: ${safeHeader(cc)}`] : []), `Subject: ${subject}`,
    'Content-Type: text/plain; charset=UTF-8', '', body,
  ];
  const data = await fetchJson<Record<string, unknown>>(context, PROVIDER, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST', token: context.accessToken, body: { raw: base64UrlEncode(rawLines.join('\r\n')) },
  });
  return { id: String(data.id ?? ''), threadId: String(data.threadId ?? '') };
}

function driveQuery(query: string): string {
  const escaped = query.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `trashed = false and (name contains '${escaped}' or fullText contains '${escaped}')`;
}

async function driveSearch(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, [DRIVE_READ]);
  const query = optionalText(input, 'query') ?? '';
  const url = withQuery('https://www.googleapis.com/drive/v3/files', {
    q: driveQuery(query), pageSize: optionalNumber(input, 'maxResults') ?? 10,
    fields: 'files(id,name,mimeType,webViewLink,modifiedTime)',
  });
  const data = await fetchJson<{ files?: Array<Record<string, unknown>> }>(context, PROVIDER, url, { token: context.accessToken });
  return { files: (data.files ?? []).map((file) => ({
    id: String(file.id ?? ''), name: String(file.name ?? ''), mimeType: String(file.mimeType ?? ''),
    webViewLink: String(file.webViewLink ?? ''), modifiedTime: String(file.modifiedTime ?? ''),
  })) };
}

async function calendarListEvents(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, [CAL_READ]);
  const url = withQuery('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    timeMin: optionalText(input, 'timeMin'), timeMax: optionalText(input, 'timeMax'),
    maxResults: optionalNumber(input, 'maxResults') ?? 10, singleEvents: true, orderBy: 'startTime',
  });
  const data = await fetchJson<{ items?: Array<Record<string, any>> }>(context, PROVIDER, url, { token: context.accessToken });
  return { events: (data.items ?? []).map((event) => ({
    id: String(event.id ?? ''), summary: String(event.summary ?? ''), start: String(event.start?.dateTime ?? event.start?.date ?? ''),
    end: String(event.end?.dateTime ?? event.end?.date ?? ''), location: String(event.location ?? ''), link: String(event.htmlLink ?? ''),
  })) };
}

async function calendarCreateEvent(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, [CAL_WRITE]);
  const summary = requireText(input, 'summary', PROVIDER);
  const start = requireText(input, 'start', PROVIDER);
  const end = requireText(input, 'end', PROVIDER);
  if (Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end))) throw new ConnectorError(PROVIDER, 'Start and end must be valid date-times.');
  const data = await fetchJson<Record<string, unknown>>(context, PROVIDER, 'https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST', token: context.accessToken,
    body: {
      summary, start: { dateTime: new Date(start).toISOString() }, end: { dateTime: new Date(end).toISOString() },
      ...(optionalText(input, 'description') ? { description: optionalText(input, 'description') } : {}),
      ...(optionalText(input, 'location') ? { location: optionalText(input, 'location') } : {}),
    },
  });
  return { id: String(data.id ?? ''), link: String(data.htmlLink ?? ''), status: String(data.status ?? '') };
}

export const googleConnector: ConnectorDefinition = {
  id: 'google',
  name: 'Google',
  description: 'Gmail, Google Drive and Google Calendar through one Google sign-in.',
  dataNote: 'Sends the search, mail and event fields you approve to Google. Tokens are kept on this device.',
  oauth: {
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scopes: [GMAIL_READ, GMAIL_SEND, DRIVE_READ, CAL_READ, CAL_WRITE],
    pkce: true, tokenAuthStyle: 'body', tokenRequestFormat: 'form',
    extraAuthParams: { access_type: 'offline', prompt: 'consent' },
  },
  actions: [
    { id: 'gmail.search', name: 'Search Gmail', description: 'Search messages in the connected Gmail account.', risk: 'read', scopes: [GMAIL_READ], run: gmailSearch },
    { id: 'gmail.getMessage', name: 'Read a Gmail message', description: 'Read one message and its plain text.', risk: 'read', scopes: [GMAIL_READ], run: gmailGetMessage },
    { id: 'gmail.send', name: 'Send Gmail', description: 'Send a plain-text email after approval.', risk: 'send', scopes: [GMAIL_SEND], run: gmailSend },
    { id: 'drive.search', name: 'Search Google Drive', description: 'Find files by name or text.', risk: 'read', scopes: [DRIVE_READ], run: driveSearch },
    { id: 'calendar.listEvents', name: 'List Google Calendar events', description: 'Read events in a time range.', risk: 'read', scopes: [CAL_READ], run: calendarListEvents },
    { id: 'calendar.createEvent', name: 'Create Google Calendar event', description: 'Create an event after approval.', risk: 'write', scopes: [CAL_WRITE], run: calendarCreateEvent },
  ],
};
