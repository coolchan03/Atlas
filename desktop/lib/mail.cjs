'use strict';
/**
 * Small IMAP and SMTP client for the Windows app's email tool. It uses only Node built-ins and reads or sends
 * through the person's own mail account with an app password. The pure helpers (MIME parse and build, IMAP event
 * parsing, address checks) are exported for tests. Nothing here logs in anywhere else or stores the password;
 * extras.cjs keeps it in the encrypted secrets store.
 */
const tlsLib = require('node:tls');
const netLib = require('node:net');
const crypto = require('node:crypto');

const LIMITS = { bodyChars: 15000, listDefault: 10, listMax: 25, maxRecipients: 10 };

const cleanText = (v, max = 200) => String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const looksLikeEmail = (v) => /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(String(v ?? '').trim());

function cleanHost(v) {
  const s = String(v ?? '').trim().toLowerCase().slice(0, 253);
  if (!/^[a-z0-9.-]+$/.test(s) || s.startsWith('.') || s.endsWith('.') || s.includes('..')) {
    throw new Error('Enter a valid mail server name, for example imap.gmail.com.');
  }
  return s;
}

function validPort(v, fallback) {
  const n = Number(v === undefined || v === null || v === '' ? fallback : v);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error('The mail server port must be a number from 1 to 65535.');
  return n;
}

/** Checks and normalizes the account settings before they are saved. Pure. */
function validateConfig(input = {}) {
  const address = String(input.address ?? '').trim().toLowerCase().slice(0, 254);
  if (!looksLikeEmail(address)) throw new Error('Enter your full email address, for example you@gmail.com.');
  return {
    address,
    name: cleanText(input.name, 80),
    imapHost: cleanHost(input.imapHost),
    imapPort: validPort(input.imapPort, 993),
    imapSecure: input.imapSecure !== false,
    smtpHost: cleanHost(input.smtpHost),
    smtpPort: validPort(input.smtpPort, 465),
    smtpSecure: input.smtpSecure !== false,
  };
}

function decodeCharset(buf, charset) {
  const label = String(charset || 'utf-8').trim().toLowerCase().replace(/^"|"$/g, '');
  const alias = label === 'latin1' || label === 'latin-1' ? 'windows-1252' : label;
  try { return new TextDecoder(alias).decode(buf); } catch { return Buffer.from(buf).toString('utf8'); }
}

/** Decodes RFC 2047 words like =?UTF-8?B?...?= in a header. Pure. */
function decodeEncodedWords(text) {
  const joined = String(text ?? '').replace(/(=\?[^?]+\?[bBqQ]\?[^?]*\?=)\s*(?==\?)/g, '$1');
  return joined.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_m, charset, enc, payload) => {
    try {
      if (enc.toLowerCase() === 'b') return decodeCharset(Buffer.from(payload, 'base64'), charset);
      const raw = payload.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (_x, h) => String.fromCharCode(parseInt(h, 16)));
      return decodeCharset(Buffer.from(raw, 'latin1'), charset);
    } catch { return payload; }
  });
}

/** Decodes quoted-printable text to a string in its charset. Pure. */
function decodeQuotedPrintable(text, charset = 'utf-8') {
  const raw = String(text ?? '').replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_x, h) => String.fromCharCode(parseInt(h, 16)));
  return decodeCharset(Buffer.from(raw, 'latin1'), charset);
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
function decodeEntities(text) {
  return String(text ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, name) => {
    const key = name.toLowerCase();
    if (key.startsWith('#x')) return String.fromCodePoint(parseInt(key.slice(2), 16));
    if (key.startsWith('#')) return String.fromCodePoint(parseInt(key.slice(1), 10));
    return NAMED[key] ?? m;
  });
}

/** Turns HTML into readable plain text. Pure. */
function htmlToText(html) {
  const text = String(html ?? '')
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote|section|article)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(text).replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function splitHeadersBody(raw) {
  const crlf = raw.indexOf('\r\n\r\n');
  if (crlf >= 0) return { headerText: raw.slice(0, crlf), body: raw.slice(crlf + 4) };
  const lf = raw.indexOf('\n\n');
  if (lf >= 0) return { headerText: raw.slice(0, lf), body: raw.slice(lf + 2) };
  return { headerText: raw, body: '' };
}

/** Header map: lower-case name to its unfolded values. Pure. */
function parseHeaderMap(headerText) {
  const map = {};
  const lines = String(headerText ?? '').split(/\r?\n/);
  const unfolded = [];
  for (const line of lines) {
    if (/^[ \t]/.test(line) && unfolded.length) unfolded[unfolded.length - 1] += ` ${line.trim()}`;
    else unfolded.push(line);
  }
  for (const line of unfolded) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (!map[key]) map[key] = [];
    map[key].push(value);
  }
  return map;
}

const firstHeader = (map, key) => (map[key] && map[key][0] ? map[key][0] : '');

function parseContentType(value) {
  const text = String(value ?? '');
  const [typeRaw, ...rest] = text.split(';');
  const params = {};
  for (const part of rest) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    let v = part.slice(i + 1).trim();
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1).replace(/\\(.)/g, '$1');
    params[k] = v;
  }
  return { type: typeRaw.trim().toLowerCase() || 'text/plain', params };
}

/** Summary of the headers shown in a list. Pure. */
function summarizeHeaders(headerText) {
  const map = parseHeaderMap(headerText);
  const messageId = /<[^<>\s]+>/.exec(firstHeader(map, 'message-id'));
  return {
    from: decodeEncodedWords(cleanText(firstHeader(map, 'from'), 200)),
    to: decodeEncodedWords(cleanText(firstHeader(map, 'to'), 200)),
    subject: decodeEncodedWords(cleanText(firstHeader(map, 'subject'), 250)) || '(no subject)',
    date: cleanText(firstHeader(map, 'date'), 80),
    messageId: messageId ? messageId[0] : '',
  };
}

function decodeTransfer(bodyBuf, encoding, charset) {
  const enc = String(encoding || '').trim().toLowerCase();
  if (enc === 'base64') return decodeCharset(Buffer.from(bodyBuf.toString('latin1').replace(/\s+/g, ''), 'base64'), charset);
  if (enc === 'quoted-printable') return decodeQuotedPrintable(bodyBuf.toString('latin1'), charset);
  return decodeCharset(bodyBuf, charset);
}

function parsePart(headerText, bodyBuf, depth, out) {
  const map = parseHeaderMap(headerText);
  const ct = parseContentType(firstHeader(map, 'content-type'));
  const disp = firstHeader(map, 'content-disposition').toLowerCase();
  const filenameRaw = ct.params.name || (/filename=("?)([^";]+)\1/i.exec(firstHeader(map, 'content-disposition')) || [])[2] || '';
  if (ct.type.startsWith('multipart/') && ct.params.boundary && depth < 5) {
    const boundary = `--${ct.params.boundary}`;
    const text = bodyBuf.toString('latin1');
    const segments = text.split(boundary).slice(1);
    for (const seg of segments) {
      if (seg.startsWith('--')) break;
      let part = seg;
      if (part.startsWith('\r\n')) part = part.slice(2); else if (part.startsWith('\n')) part = part.slice(1);
      if (part.endsWith('\r\n')) part = part.slice(0, -2); else if (part.endsWith('\n')) part = part.slice(0, -1);
      const { headerText: ph, body } = splitHeadersBody(part);
      parsePart(ph, Buffer.from(body, 'latin1'), depth + 1, out);
    }
    return;
  }
  const textType = ct.type === 'text/plain' || ct.type === 'text/html';
  if (textType && !disp.startsWith('attachment')) {
    const text = decodeTransfer(bodyBuf, firstHeader(map, 'content-transfer-encoding'), ct.params.charset);
    const readable = ct.type === 'text/html' ? htmlToText(text) : text.trim();
    if (readable) out.texts.push({ type: ct.type, text: readable });
  } else if (disp.startsWith('attachment') || filenameRaw) {
    out.attachments.push(`[Attachment: ${decodeEncodedWords(cleanText(filenameRaw, 120)) || 'file'}]`);
  }
}

/** Reads a full RFC 822 message. Returns decoded headers and the readable text. Pure. */
function parseMime(raw) {
  const rawStr = Buffer.isBuffer(raw) ? raw.toString('latin1') : String(raw ?? '');
  const { headerText, body } = splitHeadersBody(rawStr);
  const map = parseHeaderMap(headerText);
  const out = { texts: [], attachments: [] };
  parsePart(headerText, Buffer.from(body, 'latin1'), 0, out);
  const plain = out.texts.filter((t) => t.type === 'text/plain').map((t) => t.text).join('\n\n').trim();
  const html = out.texts.filter((t) => t.type === 'text/html').map((t) => t.text).join('\n\n').trim();
  let text = plain || html;
  if (out.attachments.length) text = `${text}\n\n${out.attachments.join('\n')}`.trim();
  let truncated = false;
  if (text.length > LIMITS.bodyChars) { text = `${text.slice(0, LIMITS.bodyChars).trimEnd()}\n\n[Message cut here. Open it in your mail app to read the rest.]`; truncated = true; }
  const messageId = /<[^<>\s]+>/.exec(firstHeader(map, 'message-id'));
  return {
    from: decodeEncodedWords(cleanText(firstHeader(map, 'from'), 200)),
    to: decodeEncodedWords(cleanText(firstHeader(map, 'to'), 200)),
    cc: decodeEncodedWords(cleanText(firstHeader(map, 'cc'), 200)),
    subject: decodeEncodedWords(cleanText(firstHeader(map, 'subject'), 250)) || '(no subject)',
    date: cleanText(firstHeader(map, 'date'), 80),
    messageId: messageId ? messageId[0] : '',
    references: cleanText(firstHeader(map, 'references'), 500),
    text, truncated,
  };
}

function encodeWord(text) {
  const s = cleanText(text, 300);
  if (!s) return '';
  if (/^[\x20-\x7E]*$/.test(s) && s.length <= 70) return s;
  if (/^[\x20-\x7E]*$/.test(s)) return s;
  const words = [];
  let chunk = '';
  for (const ch of s) {
    if (Buffer.byteLength(chunk + ch, 'utf8') > 42) { words.push(chunk); chunk = ''; }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w, 'utf8').toString('base64')}?=`).join('\r\n ');
}

/** Splits a recipient list like "Sam <sam@x.com>, jo@y.com" into checked {name, address} pairs. Pure. */
function parseRecipients(input) {
  const parts = Array.isArray(input) ? input : String(input ?? '').split(/[,;]/);
  const list = [];
  for (const raw of parts) {
    const entry = String(raw ?? '').replace(/[\r\n]+/g, ' ').trim();
    if (!entry) continue;
    let name = '';
    let address = entry;
    const m = /^(.*)<([^<>]+)>$/.exec(entry);
    if (m) { name = m[1].trim().replace(/^"|"$/g, ''); address = m[2].trim(); }
    if (!looksLikeEmail(address)) throw new Error(`This email address is not valid: ${cleanText(entry, 100)}`);
    list.push({ name: cleanText(name, 80), address: address.toLowerCase() });
    if (list.length > LIMITS.maxRecipients) throw new Error(`Too many recipients. Use at most ${LIMITS.maxRecipients}.`);
  }
  if (!list.length) throw new Error('Give at least one email address.');
  return list;
}

const formatRecipient = (r) => (r.name ? `${encodeWord(r.name)} <${r.address}>` : r.address);

const wrap76 = (text) => text.replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '');

/** Builds a plain-text UTF-8 email with safe headers. Pure. */
function buildMime(input) {
  const fromAddress = String(input.fromAddress ?? input.address ?? '').trim().toLowerCase();
  if (!looksLikeEmail(fromAddress)) throw new Error('The sender address is not valid.');
  const fromName = cleanText(input.fromName ?? input.name ?? '', 80);
  const to = parseRecipients(input.to);
  const cc = input.cc ? parseRecipients(input.cc) : [];
  const subject = cleanText(input.subject ?? '', 300);
  const body = String(input.body ?? '').replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
  if (!body.trim()) throw new Error('Write the email before you send it.');
  const domain = fromAddress.split('@')[1] || 'localhost';
  const messageId = /^<[^<>\s]+>$/.test(String(input.messageId ?? '')) ? input.messageId : `<${Date.now().toString(36)}.${crypto.randomBytes(8).toString('hex')}@${domain}>`;
  const headers = [
    `From: ${formatRecipient({ name: fromName, address: fromAddress })}`,
    `To: ${to.map(formatRecipient).join(', ')}`,
    ...(cc.length ? [`Cc: ${cc.map(formatRecipient).join(', ')}`] : []),
    `Subject: ${encodeWord(subject)}`,
    `Date: ${new Date(input.now || Date.now()).toUTCString()}`,
    `Message-ID: ${messageId}`,
    ...(input.inReplyTo && /^<[^<>\s]+>$/.test(input.inReplyTo) ? [`In-Reply-To: ${input.inReplyTo}`] : []),
    ...(input.references && /^[<>\s\w.@-]+$/.test(input.references) ? [`References: ${cleanText(input.references, 500)}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ];
  return { raw: `${headers.join('\r\n')}\r\n\r\n${wrap76(Buffer.from(body, 'utf8').toString('base64'))}\r\n`, messageId, to: to.map((r) => r.address), cc: cc.map((r) => r.address) };
}

/** Next complete SMTP reply in the buffer, or null when more data is needed. Pure. */
function takeSmtpReply(buf) {
  let pos = 0;
  const lines = [];
  while (true) {
    const idx = buf.indexOf('\r\n', pos);
    if (idx < 0) return null;
    const line = buf.slice(pos, idx);
    pos = idx + 2;
    if (!/^\d{3}/.test(line)) throw new Error('The mail server sent an unexpected answer.');
    lines.push(line);
    if (/^\d{3} /.test(line)) return { code: Number(line.slice(0, 3)), text: lines.join('\n'), rest: buf.slice(pos) };
  }
}

/** Next IMAP record (line plus any literal) in the buffer, or null when more data is needed. Pure. */
function takeImapEvent(buf) {
  const idx = buf.indexOf('\r\n');
  if (idx < 0) return null;
  const line = buf.slice(0, idx).toString('latin1');
  let rest = buf.slice(idx + 2);
  let literal = null;
  const m = /\{(\d+)\}$/.exec(line);
  if (m) {
    const n = Number(m[1]);
    if (rest.length < n) return null;
    literal = rest.slice(0, n);
    rest = rest.slice(n);
    if (rest[0] === 13 && rest[1] === 10) rest = rest.slice(2);
    else if (rest[0] === 10) rest = rest.slice(1);
  }
  return { event: { line, literal }, rest };
}

/** Turns an IMAP status line like "A2 OK ..." into a plain error. Pure. */
function imapError(statusLine) {
  const text = String(statusLine ?? '').replace(/^A\d+\s+/, '');
  if (/^NO\b/i.test(text) && /auth|login|password|credential|invalid/i.test(text)) {
    return 'The mail server did not accept the address and app password. For Gmail, turn on two-step verification and make an app password.';
  }
  return `The mail server refused: ${cleanText(text, 240)}`;
}

/** Message numbers from a "* SEARCH ..." line. Pure. */
function uidsFromSearch(events) {
  for (const e of events) {
    if (/^\* SEARCH\b/.test(e.line)) {
      return e.line.split(/\s+/).slice(2).map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0);
    }
  }
  return [];
}

/** Builds a message summary from FETCH events for headers and flags. Pure. */
function summaryFromFetch(events, uid) {
  const headerEvent = events.find((e) => e.literal && e.literal.length);
  const headerText = headerEvent ? headerEvent.literal.toString('utf8') : '';
  const flagsText = events.map((e) => e.line).join(' ');
  const head = summarizeHeaders(headerText);
  const uidMatch = /\bUID (\d+)/.exec(flagsText);
  return { uid: uidMatch ? Number(uidMatch[1]) : uid, ...head, unread: !/\\Seen\b/i.test(flagsText) };
}

function parseStatus(events) {
  for (const e of events) {
    const m = /\* STATUS\s+\S+\s+\(([^)]+)\)/i.exec(e.line);
    if (m) {
      const messages = /MESSAGES (\d+)/i.exec(m[1]);
      const unseen = /UNSEEN (\d+)/i.exec(m[1]);
      return { messages: messages ? Number(messages[1]) : 0, unseen: unseen ? Number(unseen[1]) : 0 };
    }
  }
  return { messages: 0, unseen: 0 };
}

function openSocket({ host, port, secure, tls = tlsLib, net = netLib }) {
  return new Promise((resolve, reject) => {
    let socket;
    const okEvent = secure ? 'secureConnect' : 'connect';
    try { socket = secure ? tls.connect({ host, port, servername: host }) : net.connect({ host, port }); }
    catch (e) { reject(e); return; }
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; socket.destroy(); reject(new Error('The mail server took too long to answer.')); } }, 25000);
    const ok = () => { if (done) return; done = true; clearTimeout(timer); socket.removeListener('error', bad); resolve(socket); };
    const bad = (e) => { if (done) return; done = true; clearTimeout(timer); socket.destroy(); reject(new Error(`Could not reach the mail server: ${cleanText(e.message || e, 160)}`)); };
    socket.once(okEvent, ok);
    socket.once('error', bad);
  });
}

function createLineReader(socket) {
  let buf = '';
  let waiter = null;
  let failure = null;
  const onData = (d) => { buf += d.toString('utf8'); pump(); };
  const onErr = (e) => { failure = e instanceof Error ? e : new Error(String(e)); if (waiter) { const w = waiter; waiter = null; w.reject(failure); } };
  const onClose = () => onErr(new Error('The mail server closed the connection.'));
  socket.on('data', onData); socket.on('error', onErr); socket.on('close', onClose);
  function pump() {
    if (!waiter) return;
    try {
      const r = takeSmtpReply(buf);
      if (r) { buf = r.rest; const w = waiter; waiter = null; w.resolve(r); }
    } catch (e) { onErr(e); if (waiter) { const w = waiter; waiter = null; w.reject(failure); } }
  }
  return {
    read() { if (failure) return Promise.reject(failure); return new Promise((resolve, reject) => { waiter = { resolve, reject }; pump(); }); },
    write(s) { socket.write(s); },
    detach() {
      socket.removeListener('data', onData); socket.removeListener('error', onErr); socket.removeListener('close', onClose);
      try { socket.setTimeout(0); } catch { /* not set */ }
      return socket;
    },
  };
}

function upgradeToTls(rawSocket, host, tls = tlsLib) {
  return new Promise((resolve, reject) => {
    const secure = tls.connect({ socket: rawSocket, servername: host });
    const timer = setTimeout(() => { secure.destroy(); reject(new Error('The secure connection took too long.')); }, 20000);
    secure.once('secureConnect', () => { clearTimeout(timer); resolve(secure); });
    secure.once('error', (e) => { clearTimeout(timer); reject(new Error(`The secure connection failed: ${cleanText(e.message || e, 160)}`)); });
  });
}

function createImap(socket, host, tls = tlsLib) {
  let buf = Buffer.alloc(0);
  const queue = [];
  const waiters = [];
  let dead = null;
  let counter = 0;
  let bound = null;
  function fail(e) {
    dead = e instanceof Error ? e : new Error(String(e));
    while (waiters.length) waiters.shift().reject(dead);
  }
  function settle() {
    while (waiters.length) {
      const w = waiters[0];
      const idx = w.tag
        ? queue.findIndex((e) => e.line === w.tag || e.line.startsWith(`${w.tag} `))
        : queue.findIndex(w.pred);
      if (idx < 0) break;
      const evs = queue.splice(0, idx + 1);
      waiters.shift();
      w.resolve(evs);
    }
  }
  function parse() {
    while (true) {
      const parsed = takeImapEvent(buf);
      if (!parsed) break;
      buf = parsed.rest;
      queue.push(parsed.event);
    }
    settle();
  }
  function attach(sock) {
    const onData = (d) => { buf = Buffer.concat([buf, d]); parse(); };
    const onErr = (e) => fail(e);
    const onClose = () => fail(new Error('The mail server closed the connection.'));
    sock.on('data', onData); sock.on('error', onErr); sock.on('close', onClose);
    const timer = setTimeout(() => fail(new Error('The mail server took too long to answer.')), 30000);
    bound = { sock, onData, onErr, onClose, timer };
  }
  function detach() {
    if (!bound) return null;
    const { sock, onData, onErr, onClose, timer } = bound;
    clearTimeout(timer);
    sock.removeListener('data', onData); sock.removeListener('error', onErr); sock.removeListener('close', onClose);
    bound = null;
    return sock;
  }
  attach(socket);
  const next = (tag, pred) => new Promise((resolve, reject) => {
    if (dead) { reject(dead); return; }
    waiters.push({ tag, pred, resolve, reject });
    settle();
  });
  return {
    rawSocket: () => bound?.sock,
    async greeting() {
      const evs = await next(null, (e) => e.line.startsWith('* '));
      const line = evs[0].line;
      if (/^\* (BYE|NO)\b/i.test(line)) throw new Error(imapError(line.replace(/^\*/, 'A0')));
      return line;
    },
    async cmd(text) {
      counter += 1;
      const tag = `A${counter}`;
      if (dead) throw dead;
      bound?.sock.write(`${tag} ${text}\r\n`);
      const evs = await next(tag);
      const status = evs[evs.length - 1].line;
      if (!new RegExp(`^${tag} OK( |$)`, 'i').test(status)) throw new Error(imapError(status));
      return evs;
    },
    async startTls() {
      const raw = detach();
      const secure = await upgradeToTls(raw, host, tls);
      buf = Buffer.alloc(0);
      attach(secure);
      counter += 1;
    },
    end() { try { detach()?.end(); } catch { /* already closed */ } },
  };
}

const imapQuote = (s) => `"${String(s).replace(/[\r\n]+/g, ' ').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

async function imapOpen({ config, password, tls = tlsLib, net = netLib }) {
  if (!password) throw new Error('Add your mail app password under Coding rules first.');
  const socket = await openSocket({ host: config.imapHost, port: config.imapPort, secure: config.imapSecure, tls, net });
  const imap = createImap(socket, config.imapHost, tls);
  try {
    await imap.greeting();
    if (!config.imapSecure) {
      const caps = await imap.cmd('CAPABILITY');
      if (!caps.some((e) => /\bSTARTTLS\b/i.test(e.line))) throw new Error('This mail server does not offer a secure connection on this port. Use port 993.');
      await imap.cmd('STARTTLS');
      await imap.startTls();
    }
    await imap.cmd(`LOGIN ${imapQuote(config.address)} ${imapQuote(password)}`);
    return imap;
  } catch (e) {
    imap.end();
    throw e;
  }
}

/** Checks the account and returns how many messages and unread messages are in the inbox. */
async function imapCheck({ config, password, tls, net }) {
  const imap = await imapOpen({ config, password, tls, net });
  try {
    await imap.cmd('EXAMINE "INBOX"');
    const events = await imap.cmd('STATUS "INBOX" (MESSAGES UNSEEN)');
    const counts = parseStatus(events);
    await imap.cmd('LOGOUT').catch(() => {});
    imap.end();
    return { ok: true, ...counts };
  } catch (e) {
    imap.end();
    throw e;
  }
}

/** Lists recent inbox messages, newest first, with sender, subject and date. Reading does not mark them read. */
async function imapList({ config, password, query = '', limit, unreadOnly = false, tls, net }) {
  const n = Math.min(LIMITS.listMax, Math.max(1, Number(limit) || LIMITS.listDefault));
  const imap = await imapOpen({ config, password, tls, net });
  try {
    await imap.cmd('EXAMINE "INBOX"');
    const words = cleanText(query, 120);
    const parts = [];
    if (unreadOnly) parts.push('UNSEEN');
    if (words) {
      const q = imapQuote(words);
      parts.push(`OR SUBJECT ${q} FROM ${q}`);
    }
    if (!parts.length) parts.push('ALL');
    const searchCmd = `/^[\x00-\x7F]*$/.test(words) ? '' : 'CHARSET UTF-8 '`;
    const searchEvents = await imap.cmd(`UID SEARCH ${searchCmd}${parts.join(' ')}`);
    const uids = uidsFromSearch(searchEvents).slice(-n).reverse();
    const messages = [];
    for (const uid of uids) {
      const events = await imap.cmd(`UID FETCH ${uid} (UID FLAGS BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE MESSAGE-ID)])`);
      messages.push(summaryFromFetch(events, uid));
    }
    await imap.cmd('LOGOUT').catch(() => {});
    imap.end();
    return { messages, unreadOnly };
  } catch (e) {
    imap.end();
    throw e;
  }
}

/** Reads one message in full and returns its headers and readable text. Does not mark it read. */
async function imapRead({ config, password, uid, tls, net }) {
  const id = Number(uid);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Give a message number from the inbox list.');
  const imap = await imapOpen({ config, password, tls, net });
  try {
    await imap.cmd('EXAMINE "INBOX"');
    const events = await imap.cmd(`UID FETCH ${id} (UID BODY.PEEK[])`);
    const literal = events.filter((e) => e.literal && e.literal.length).sort((a, b) => b.literal.length - a.literal.length)[0];
    if (!literal) throw new Error('That message was not found in the inbox. List the inbox again to get the current numbers.');
    const parsed = parseMime(literal.literal);
    const uidMatch = /\bUID (\d+)/.exec(events.map((e) => e.line).join(' '));
    await imap.cmd('LOGOUT').catch(() => {});
    imap.end();
    return { uid: uidMatch ? Number(uidMatch[1]) : id, ...parsed };
  } catch (e) {
    imap.end();
    throw e;
  }
}

/** Sends one plain-text email through the person's SMTP server after the app already asked for approval. */
async function smtpSend({ config, password, to, cc, subject, body, inReplyTo, references, fromName, tls = tlsLib, net = netLib }) {
  if (!password) throw new Error('Add your mail app password under Coding rules first.');
  const mail = buildMime({ fromAddress: config.address, fromName: fromName ?? config.name ?? '', to, cc, subject, body, inReplyTo, references });
  const recipients = [...mail.to, ...mail.cc];
  const socket = await openSocket({ host: config.smtpHost, port: config.smtpPort, secure: config.smtpSecure, tls, net });
  let reader = createLineReader(socket);
  const write = (line) => reader.write(`${line}\r\n`);
  const expect = async (codes) => {
    const r = await reader.read();
    if (!codes.includes(r.code)) throw new Error(`The mail server refused (${r.code}): ${cleanText(r.text, 220)}`);
    return r;
  };
  try {
    await expect([220]);
    const helo = cleanHost(config.smtpHost);
    const ehlo = async () => { write(`EHLO ${helo}`); return expect([250]); };
    let caps = await ehlo();
    if (!config.smtpSecure) {
      if (!caps.text.split('\n').some((l) => /STARTTLS/i.test(l))) {
        throw new Error('This mail server does not offer STARTTLS on this port. Use port 465 with SSL/TLS.');
      }
      write('STARTTLS');
      await expect([220]);
      const raw = reader.detach();
      const secure = await upgradeToTls(raw, config.smtpHost, tls);
      reader = createLineReader(secure);
      caps = await (async () => { reader.write(`EHLO ${helo}\r\n`); return expect([250]); })();
    }
    const authText = caps.text.split('\n').filter((l) => /AUTH\b/i.test(l)).join(' ');
    if (/PLAIN\b/i.test(authText)) {
      reader.write(`AUTH PLAIN ${Buffer.from(`\0${config.address}\0${password}`, 'utf8').toString('base64')}\r\n`);
      await expect([235]);
    } else if (/LOGIN\b/i.test(authText)) {
      write('AUTH LOGIN'); await expect([334]);
      reader.write(`${Buffer.from(config.address, 'utf8').toString('base64')}\r\n`); await expect([334]);
      reader.write(`${Buffer.from(password, 'utf8').toString('base64')}\r\n`); await expect([235]);
    } else {
      throw new Error('This mail server did not offer a sign-in method. Check the SMTP server name and port.');
    }
    write(`MAIL FROM:<${config.address}>`); await expect([250]);
    for (const rcpt of recipients) { write(`RCPT TO:<${rcpt}>`); await expect([250, 251]); }
    write('DATA'); await expect([354]);
    const stuffed = mail.raw.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
    reader.write(`${stuffed}\r\n.\r\n`);
    await expect([250]);
    write('QUIT');
    reader.detach().end();
    return { ok: true, messageId: mail.messageId, to: mail.to, cc: mail.cc };
  } catch (e) {
    try { reader.detach().destroy(); } catch { /* already closed */ }
    throw e;
  }
}

module.exports = {
  LIMITS, validateConfig, looksLikeEmail, decodeEncodedWords, decodeQuotedPrintable, htmlToText,
  parseHeaderMap, summarizeHeaders, parseMime, buildMime, parseRecipients, encodeWord,
  takeSmtpReply, takeImapEvent, imapError, uidsFromSearch, summaryFromFetch, parseStatus,
  imapCheck, imapList, imapRead, smtpSend,
};
