/**
 * The Windows email helper (desktop/lib/mail.cjs) is pure Node: these tests cover its MIME reading and writing,
 * header decoding, address checks, IMAP and SMTP reply parsing, and the settings handlers in extras.cjs.
 */
const mail = require('../../../desktop/lib/mail.cjs');
const extras = require('../../../desktop/lib/extras.cjs');

describe('mail MIME and headers', () => {
  it('decodes encoded subjects and quoted-printable text', () => {
    expect(mail.decodeEncodedWords('=?UTF-8?B?Q2Fmw6k=?= =?UTF-8?Q?_menu?=')).toBe('Café menu');
    expect(mail.decodeQuotedPrintable('Price =E2=82=AC5 =\r\nnow', 'utf-8')).toContain('€5 now');
  });

  it('reads a multipart message, prefers plain text, and notes an attachment', () => {
    const raw = [
      'From: Sam <sam@example.com>', 'To: me@example.com', 'Subject: =?UTF-8?B?SGVsbG8=?=', 'Message-ID: <abc@example.com>',
      'Content-Type: multipart/mixed; boundary="b1"', '',
      '--b1', 'Content-Type: text/plain; charset=utf-8', '', 'Hello there', '--b1',
      'Content-Type: text/html; charset=utf-8', '', '<p>Hello <b>there</b></p>', '--b1',
      'Content-Type: application/pdf; name="Bill.pdf"', 'Content-Disposition: attachment; filename="Bill.pdf"', 'Content-Transfer-Encoding: base64', '', 'JVBERi0=',
      '--b1--', '',
    ].join('\r\n');
    const parsed = mail.parseMime(raw);
    expect(parsed.subject).toBe('Hello');
    expect(parsed.text).toContain('Hello there');
    expect(parsed.text).toContain('[Attachment: Bill.pdf]');
    expect(parsed.text).not.toContain('<b>');
    expect(parsed.messageId).toBe('<abc@example.com>');
  });

  it('turns HTML mail into readable text when there is no plain part', () => {
    const raw = 'From: a@b.com\r\nSubject: Hi\r\nContent-Type: text/html\r\n\r\n<div>One &amp; two</div><p>Three<br>Four</p>';
    expect(mail.parseMime(raw).text).toBe('One & two\nThree\nFour');
  });

  it('builds a UTF-8 email with safe headers and thread links', () => {
    const built = mail.buildMime({
      fromAddress: 'me@example.com', fromName: 'José', to: 'Sam <sam@example.com>, other@example.com', cc: 'cc@example.com',
      subject: 'About lunch – tomorrow', body: 'See you at noon.', inReplyTo: '<abc@example.com>', references: '<abc@example.com>',
    });
    expect(built.to).toEqual(['sam@example.com', 'other@example.com']);
    expect(built.raw).toMatch(/^From: =\?UTF-8\?B\?/);
    expect(built.raw).toContain('To: Sam <sam@example.com>, other@example.com');
    expect(built.raw).toContain('In-Reply-To: <abc@example.com>');
    expect(built.raw).toContain('Content-Transfer-Encoding: base64');
    const body = built.raw.split('\r\n\r\n')[1].replace(/\s+/g, '');
    expect(Buffer.from(body, 'base64').toString('utf8')).toBe('See you at noon.');
  });

  it('rejects bad addresses and stripped header injection', () => {
    expect(() => mail.parseRecipients('not-an-address')).toThrow(/not valid/);
    expect(() => mail.parseRecipients('a@b.com\r\nBcc: x@y.com')).toThrow(/not valid/);
    const built = mail.buildMime({ fromAddress: 'me@example.com', to: 'sam@example.com', subject: 'Hi\r\nBcc: x@y.com', body: 'Text' });
    expect(built.raw).not.toMatch(/^Bcc:/m);
    expect(built.raw).toContain('Subject: Hi Bcc: x@y.com');
  });

  it('checks account settings and rejects bad host or port', () => {
    const clean = mail.validateConfig({ address: 'Me@Example.com', imapHost: 'imap.gmail.com', imapPort: 993, smtpHost: 'smtp.gmail.com', smtpPort: 465 });
    expect(clean).toMatchObject({ address: 'me@example.com', imapSecure: true, smtpSecure: true });
    expect(() => mail.validateConfig({ address: 'bad', imapHost: 'imap.gmail.com', smtpHost: 'smtp.gmail.com' })).toThrow(/email address/);
    expect(() => mail.validateConfig({ address: 'a@b.com', imapHost: 'https://imap.gmail.com', smtpHost: 'smtp.gmail.com' })).toThrow(/server name/);
    expect(() => mail.validateConfig({ address: 'a@b.com', imapHost: 'imap.gmail.com', imapPort: 70000, smtpHost: 'smtp.gmail.com' })).toThrow(/port/);
  });
});

describe('IMAP and SMTP protocol pieces', () => {
  it('reads IMAP events with literals and finds UIDs from SEARCH', () => {
    const buf = Buffer.from('* SEARCH 4 9 12\r\nA1 OK SEARCH done\r\n', 'latin1');
    const first = mail.takeImapEvent(buf);
    expect(first.event.line).toBe('* SEARCH 4 9 12');
    expect(mail.uidsFromSearch([first.event])).toEqual([4, 9, 12]);
    const header = Buffer.from('From: Sam <sam@example.com>\r\nSubject: Hello\r\n\r\n', 'latin1');
    const fetch = Buffer.concat([
      Buffer.from(`* 1 FETCH (UID 9 FLAGS (\\Seen) BODY[HEADER.FIELDS (FROM SUBJECT)] {${header.length}}\r\n`, 'latin1'),
      header,
      Buffer.from(')\r\nA2 OK FETCH done\r\n', 'latin1'),
    ]);
    const ev1 = mail.takeImapEvent(fetch);
    expect(ev1.event.literal.toString('utf8')).toContain('Subject: Hello');
    const summary = mail.summaryFromFetch([ev1.event], 9);
    expect(summary).toMatchObject({ uid: 9, from: 'Sam <sam@example.com>', subject: 'Hello', unread: false });
    const noSeen = mail.summaryFromFetch([{ line: '* 1 FETCH (UID 9 FLAGS ())', literal: Buffer.from('Subject: Hi\r\n\r\n') }], 9);
    expect(noSeen.unread).toBe(true);
  });

  it('reads inbox status counts and turns a refused login into a clear sentence', () => {
    expect(mail.parseStatus([{ line: '* STATUS INBOX (MESSAGES 12 UNSEEN 3)' }])).toEqual({ messages: 12, unseen: 3 });
    expect(mail.imapError('A2 NO [AUTHENTICATIONFAILED] Invalid credentials')).toMatch(/app password/);
  });

  it('reads SMTP replies, including multiline capability lists', () => {
    const partial = '250-smtp.example.com\r\n250-START';
    expect(mail.takeSmtpReply(partial)).toBeNull();
    const reply = mail.takeSmtpReply('250-smtp.example.com\r\n250 AUTH PLAIN LOGIN\r\nNEXT');
    expect(reply.code).toBe(250);
    expect(reply.text).toContain('AUTH PLAIN LOGIN');
    expect(reply.rest).toBe('NEXT');
    expect(mail.takeSmtpReply('535 5.7.8 bad password\r\n')).toMatchObject({ code: 535 });
  });
});

describe('mail settings handlers in the Windows extras', () => {
  function registerWithSecrets() {
    const store: Record<string, string> = {};
    const handlers: Record<string, (e?: any, req?: any) => any> = {};
    const secrets = { get: (k: string) => store[k] ?? null, set: (k: string, v: string) => { store[k] = v; }, remove: (k: string) => { delete store[k]; } };
    const ipcMain = { handle: (channel: string, fn: any) => { handlers[channel] = fn; } };
    extras.register({
      ipcMain, electron: { desktopCapturer: {}, screen: {}, shell: {} }, diskfs: { real: (p: string) => p },
      userData: '/tmp/atlas-mail-test', send: () => {}, secrets: { ...secrets, __testNoAutoInstall: true } as any,
    });
    const call = async (name: string, req?: any) => {
      const out = await handlers[`ext:${name}`](null, req);
      if (out && out.__err) throw new Error(out.__err.message);
      return out;
    };
    return { call, store };
  }

  it('saves, reports, keeps the password when only settings change, and clears the account', async () => {
    const { call } = registerWithSecrets();
    expect(await call('mail:status')).toEqual({ configured: false });
    const saved = await call('mail:save', {
      address: 'Me@Example.com', name: 'Me', imapHost: 'imap.gmail.com', imapPort: 993, imapSecure: true,
      smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpSecure: true, password: 'app pass word',
    });
    expect(saved).toMatchObject({ ok: true, hasPassword: true, account: { address: 'me@example.com' } });
    const status = await call('mail:status');
    expect(status).toMatchObject({ configured: true, hasPassword: true });
    expect(JSON.stringify(status)).not.toContain('app pass word');
    await call('mail:save', {
      address: 'me@example.com', imapHost: 'imap.gmail.com', imapPort: 993, smtpHost: 'smtp.gmail.com', smtpPort: 587, smtpSecure: false,
    });
    expect(await call('mail:status')).toMatchObject({ configured: true, hasPassword: true, account: { smtpPort: 587, smtpSecure: false } });
    await call('mail:clear');
    expect(await call('mail:status')).toEqual({ configured: false });
    await expect(call('mail:list', {})).rejects.toThrow(/No email account is connected/);
  });

  it('refuses to save without a password the first time', async () => {
    const { call } = registerWithSecrets();
    await expect(call('mail:save', { address: 'me@example.com', imapHost: 'imap.gmail.com', smtpHost: 'smtp.gmail.com' })).rejects.toThrow(/app password/);
  });
});

export {};
