import { fetchJson, optionalNumber, optionalText, requireText, withQuery } from '../http';
import { ConnectorError, requireConnectorScopes, type ConnectorActionContext, type ConnectorDefinition } from '../types';

const PROVIDER = 'Microsoft';
const SCOPES = ['User.Read', 'Mail.ReadWrite', 'Mail.Send', 'Calendars.ReadWrite', 'Files.Read.All', 'offline_access'] as const;

function graphUrl(path: string): string {
  return `https://graph.microsoft.com/v1.0${path}`;
}

async function searchMail(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['Mail.ReadWrite']);
  const query = optionalText(input, 'query');
  const url = withQuery(graphUrl('/me/messages'), {
    $top: optionalNumber(input, 'maxResults') ?? 10,
    ...(query ? { $search: `"${query.replace(/"/g, ' ')}"` } : {}),
    $orderby: query ? undefined : 'receivedDateTime desc',
  });
  const data = await fetchJson<{ value?: Array<Record<string, any>> }>(context, PROVIDER, url, { token: context.accessToken });
  return { messages: (data.value ?? []).map((message) => ({
    id: String(message.id ?? ''), subject: String(message.subject ?? ''),
    from: String(message.from?.emailAddress?.address ?? ''), receivedAt: String(message.receivedDateTime ?? ''),
    preview: String(message.bodyPreview ?? ''),
  })) };
}

async function sendMail(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['Mail.Send']);
  const to = requireText(input, 'to', PROVIDER);
  const subject = requireText(input, 'subject', PROVIDER);
  const body = requireText(input, 'body', PROVIDER);
  const cc = optionalText(input, 'cc');
  await fetchJson(context, PROVIDER, graphUrl('/me/sendMail'), {
    method: 'POST', token: context.accessToken,
    body: {
      message: {
        subject, body: { contentType: 'Text', content: body },
        toRecipients: [{ emailAddress: { address: to } }],
        ...(cc ? { ccRecipients: [{ emailAddress: { address: cc } }] } : {}),
      },
      saveToSentItems: true,
    },
  });
  return { ok: true };
}

async function listEvents(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['Calendars.ReadWrite']);
  const start = optionalText(input, 'start') ?? new Date().toISOString();
  const end = optionalText(input, 'end') ?? new Date(Date.now() + 7 * 86400000).toISOString();
  if (Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end))) throw new ConnectorError(PROVIDER, 'Start and end must be valid date-times.');
  const url = withQuery(graphUrl('/me/calendarView'), { startDateTime: start, endDateTime: end, $top: optionalNumber(input, 'maxResults') ?? 10 });
  const data = await fetchJson<{ value?: Array<Record<string, any>> }>(context, PROVIDER, url, { token: context.accessToken });
  return { events: (data.value ?? []).map((event) => ({
    id: String(event.id ?? ''), subject: String(event.subject ?? ''),
    start: String(event.start?.dateTime ?? ''), end: String(event.end?.dateTime ?? ''), link: String(event.webLink ?? ''),
  })) };
}

async function searchDrive(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['Files.Read.All']);
  const query = optionalText(input, 'query') ?? '';
  const url = `https://graph.microsoft.com/v1.0/me/drive/root/search(q='${encodeURIComponent(query)}')`;
  const data = await fetchJson<{ value?: Array<Record<string, any>> }>(context, PROVIDER, withQuery(url, { $top: optionalNumber(input, 'maxResults') ?? 10 }), { token: context.accessToken });
  return { files: (data.value ?? []).map((file) => ({
    id: String(file.id ?? ''), name: String(file.name ?? ''), webUrl: String(file.webUrl ?? ''),
    modifiedTime: String(file.lastModifiedDateTime ?? ''),
  })) };
}

export const microsoftConnector: ConnectorDefinition = {
  id: 'microsoft',
  name: 'Microsoft 365',
  description: 'Outlook mail, calendar and OneDrive through one Microsoft sign-in.',
  dataNote: 'Sends the mail, calendar and file fields you approve to Microsoft Graph. Tokens stay on this device.',
  oauth: {
    authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scopes: SCOPES, pkce: true, tokenAuthStyle: 'body', tokenRequestFormat: 'form',
  },
  actions: [
    { id: 'mail.search', name: 'Search Outlook mail', description: 'Search mail in the connected Microsoft account.', risk: 'read', scopes: ['Mail.ReadWrite'], run: searchMail },
    { id: 'mail.send', name: 'Send Outlook mail', description: 'Send a plain-text mail after approval.', risk: 'send', scopes: ['Mail.Send'], run: sendMail },
    { id: 'calendar.listEvents', name: 'List Outlook calendar events', description: 'Read calendar events in a time range.', risk: 'read', scopes: ['Calendars.ReadWrite'], run: listEvents },
    { id: 'drive.search', name: 'Search OneDrive', description: 'Find files in OneDrive.', risk: 'read', scopes: ['Files.Read.All'], run: searchDrive },
  ],
};
