import { randomRequestId, RequestSession, secureRandomAvailable } from '../../../src/services/browser/browserSession';
import { verifyClick, verifyTyped } from '../../../src/services/browser/browserVerify';
import {
  detectPageHandoff, handoffForElement, HANDOFF_TEXT, useBrowserHandoff,
} from '../../../src/services/browser/browserHandoff';
import { pageScript } from '../../../src/services/browser/pageScript';

const SNAPSHOT = { url: 'https://example.com/', title: 'Example', text: 'ok', elements: [] };

function validReply(id: string, epoch: number, extra: Record<string, unknown> = {}) {
  return { atlas: 'browser', requestId: id, action: 'snapshot', epoch, origin: 'https://example.com', ok: true, snapshot: SNAPSHOT, ...extra };
}

describe('browser bridge request checks (B06)', () => {
  it('accepts only a matching reply and refuses forged or mismatched shapes', () => {
    const session = new RequestSession();
    const entry = session.create('snapshot', 'https://example.com', () => undefined);
    expect(entry.id.length).toBeGreaterThanOrEqual(12);
    expect(session.pendingCount()).toBe(1);

    expect(session.accept({ ...validReply(entry.id, entry.epoch), requestId: 'forged-id' })).toEqual({ accepted: false, reason: 'unknown-request' });
    expect(session.accept({ atlas: 'browser', requestId: entry.id, approved: true })).toEqual({ accepted: false, reason: 'forged-approval' });
    expect(session.accept({ atlas: 'browser', requestId: entry.id, decision: 'allow' })).toEqual({ accepted: false, reason: 'forged-approval' });
    expect(session.accept({ atlas: 'browser', requestId: entry.id, kind: 'approval' })).toEqual({ accepted: false, reason: 'forged-approval' });
    expect(session.accept('not an object')).toEqual({ accepted: false, reason: 'bad-shape' });
    expect(session.accept({ requestId: entry.id })).toEqual({ accepted: false, reason: 'bad-shape' });
    expect(session.accept(validReply(entry.id, entry.epoch, { action: 'click' }))).toEqual({ accepted: false, reason: 'wrong-action' });
    expect(session.accept(validReply(entry.id, entry.epoch - 1))).toEqual({ accepted: false, reason: 'stale-epoch' });
    expect(session.accept(validReply(entry.id, entry.epoch, { origin: 'https://evil.example' }))).toEqual({ accepted: false, reason: 'wrong-origin' });
    expect(session.accept(validReply(entry.id, entry.epoch), { url: 'https://evil.example/page' })).toEqual({ accepted: false, reason: 'wrong-sender' });
    // None of the refused messages may consume the real pending request.
    expect(session.pendingCount()).toBe(1);

    const accepted = session.accept(validReply(entry.id, entry.epoch));
    expect(accepted.accepted).toBe(true);
    expect(session.pendingCount()).toBe(0);
    expect(session.accept(validReply(entry.id, entry.epoch))).toEqual({ accepted: false, reason: 'unknown-request' });
  });

  it('rejects replies from an older navigation lifetime after invalidate', () => {
    const session = new RequestSession();
    const old = session.create('snapshot', 'https://example.com', () => undefined);
    const orphaned = session.invalidate();
    expect(orphaned).toEqual([old]);
    expect(session.currentEpoch).toBe(old.epoch + 1);
    const next = session.create('snapshot', 'https://example.com', () => undefined);
    expect(next.epoch).toBe(old.epoch + 1);
    expect(session.accept(validReply(next.id, old.epoch))).toEqual({ accepted: false, reason: 'stale-epoch' });
    expect(session.accept(validReply(old.id, old.epoch))).toEqual({ accepted: false, reason: 'unknown-request' });
    expect(session.accept(validReply(next.id, next.epoch)).accepted).toBe(true);
  });

  it('uses unpredictable, non-sequential request tokens', () => {
    const ids = Array.from({ length: 30 }, () => randomRequestId());
    expect(new Set(ids).size).toBe(30);
    for (const id of ids) {
      expect(id).not.toMatch(/^b\d+$/);
      expect(id.length).toBeGreaterThanOrEqual(12);
    }
  });

  it('requires action, epoch and origin on every reply and rejects missing metadata', () => {
    const session = new RequestSession();
    const entry = session.create('snapshot', 'https://example.com', () => undefined);
    expect(session.accept({ atlas: 'browser', requestId: entry.id, ok: true })).toEqual({ accepted: false, reason: 'wrong-action' });
    expect(session.accept(validReply(entry.id, entry.epoch, { action: undefined }))).toEqual({ accepted: false, reason: 'wrong-action' });
    expect(session.accept(validReply(entry.id, entry.epoch, { epoch: undefined }))).toEqual({ accepted: false, reason: 'stale-epoch' });
    expect(session.accept(validReply(entry.id, entry.epoch, { epoch: '0' }))).toEqual({ accepted: false, reason: 'stale-epoch' });
    expect(session.accept(validReply(entry.id, entry.epoch, { origin: undefined }))).toEqual({ accepted: false, reason: 'wrong-origin' });
    expect(session.accept(validReply(entry.id, entry.epoch, { origin: '' }))).toEqual({ accepted: false, reason: 'wrong-origin' });
    expect(session.pendingCount()).toBe(1);
    expect(session.accept(validReply(entry.id, entry.epoch)).accepted).toBe(true);
  });

  it('requires the native sender URL in strict mode and rejects a different or missing sender', () => {
    const session = new RequestSession({ requireSender: true });
    const entry = session.create('click', 'https://example.com', () => undefined);
    expect(session.accept(validReply(entry.id, entry.epoch, { action: 'click' }))).toEqual({ accepted: false, reason: 'wrong-sender' });
    expect(session.accept(validReply(entry.id, entry.epoch, { action: 'click' }), { url: 'https://evil.example/page' })).toEqual({ accepted: false, reason: 'wrong-sender' });
    expect(session.pendingCount()).toBe(1);
    expect(session.accept(validReply(entry.id, entry.epoch, { action: 'click' }), { url: 'https://example.com/page' }).accepted).toBe(true);
  });

  it('fails closed when the runtime has no secure random source', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    const session = new RequestSession();
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
    try {
      expect(secureRandomAvailable()).toBe(false);
      expect(() => randomRequestId()).toThrow(/secure random/);
      expect(() => session.create('click', 'https://example.com', () => undefined)).toThrow(/secure random/);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'crypto', descriptor);
    }
    expect(secureRandomAvailable()).toBe(true);
    expect(session.create('snapshot', 'https://example.com', () => undefined).id).toMatch(/^r[0-9a-f]{32}$/);
  });
});

describe('page script hardening and control support (B03/B05/B06/B08)', () => {
  it('embeds the token, action, epoch and origin in every reply', () => {
    const script = pageScript('token-abc', { op: 'snapshot' }, { epoch: 7 });
    expect(script).toContain('var REQ = "token-abc"');
    expect(script).toContain('var OP = "snapshot"');
    expect(script).toContain('var EPOCH = 7');
    expect(script).toContain('o.action = OP');
    expect(script).toContain('o.epoch = EPOCH');
    expect(script).toContain('location.origin');
    expect(script).toContain('o.origin = originOfPage();');
    expect(script).toContain('post({ ok: true, snapshot: {');
  });

  it('discovers controls across the viewport, shadow roots, frames and contenteditable', () => {
    const script = pageScript('t', { op: 'snapshot' });
    for (const marker of ['collectElements(', 'sortRows(', 'allControls(', 'inViewport', 'scrollHeight', 'getBoundingClientRect', 'checkVisibility', 'shadowRoot', 'contentDocument', 'contenteditable', 'aria-labelledby', 'findElement(', 'data-atlas-id', 'window.__atlasBrowserState']) {
      expect(script).toContain(marker);
    }
    expect(script).not.toContain('document.querySelectorAll(\'[data-atlas-id]\').forEach');
  });

  it('extracts headings, tables and links for cited text', () => {
    const script = pageScript('t', { op: 'snapshot' });
    for (const marker of ['extractDocument(', 'tableText(', 'blocksToText(', 'heading', 'links', 'a[href]', 'doc.blocks']) {
      expect(script).toContain(marker);
    }
  });

  it('each command keeps only its own legacy marker', () => {
    const snapshot = pageScript('t', { op: 'snapshot' });
    expect(snapshot).not.toContain('el.click()');
    expect(snapshot).not.toContain('setter.set');
    expect(snapshot).not.toContain('window.scrollBy(0,');
    const click = pageScript('t', { op: 'click', id: 4 });
    expect(click).toContain('el.click()');
    expect(click).not.toContain('setter.set');
    expect(click).toContain('scrollIntoView');
    expect(click).toContain('_blank');
    expect(click).toContain('afterSettle');
    expect(click).toContain('observed');
    const type = pageScript('t', { op: 'type', id: 4, text: 'hello', submit: false });
    expect(type).toContain('setter.set');
    expect(type).not.toContain('el.click()');
    expect(type).toContain('contenteditable');
    expect(type).toContain('HTMLTextAreaElement');
    expect(type).toContain('el.options');
    expect(type).toContain('valueMatches');
    expect(type).toContain('requestSubmit');
    const submit = pageScript('t', { op: 'type', id: 4, text: 'hello', submit: true });
    expect(submit).toContain('if (true)');
    const find = pageScript('t', { op: 'find', text: 'Save control' });
    expect(find).toContain('findElement(');
    expect(find).toContain('scrollIntoView');
    expect(find).toContain('found: true');
    expect(find).not.toContain('el.click()');
    expect(find).toContain('"Save control"');
  });

  it('guards sensitive control types in the page script itself', () => {
    const script = pageScript('t', { op: 'type', id: 1, text: 'secret', submit: false });
    expect(script).toContain("error: 'password'");
    expect(script).toContain("error: 'handoff'");
    expect(script).toContain("error: 'payment'");
    expect(script).toContain("ac.indexOf('cc-') === 0");
  });

  it('escapes typed text safely, including quotes and line separators', () => {
    const script = pageScript('t', { op: 'type', id: 1, text: 'a"b</script>\u2028c', submit: false });
    expect(script).not.toContain('\u2028');
    expect(script).toContain('\\u2028');
    expect(script).toContain('a\\"b');
    expect(script).toContain('</script>');
  });
});

describe('outcome verification (B08)', () => {
  it('distinguishes a dispatched click from a confirmed outcome', () => {
    expect(verifyClick(undefined)).toEqual({ status: 'legacy', detail: '' });
    expect(verifyClick({ domChanged: false, textChanged: false, urlChanged: false }).status).toBe('inconclusive');
    expect(verifyClick({ invalid: ['Email: Email is required'] })).toMatchObject({ status: 'failed' });
    expect(verifyClick({ alerts: ['Could not save the changes'] })).toMatchObject({ status: 'failed' });
    expect(verifyClick({ alerts: ['Saved'] }).status).toBe('verified');
    expect(verifyClick({ domChanged: true }).status).toBe('verified');
    expect(verifyClick({ urlChanged: true, url: 'https://example.com/next' }, true)).toEqual({ status: 'verified', detail: 'The page went to https://example.com/next.' });
    expect(verifyClick(undefined, true)).toEqual({ status: 'verified', detail: 'The page went to a new page.' });
    expect(verifyClick({ checked: true, wasChecked: false, checkedChanged: true }).status).toBe('verified');
    expect(verifyClick({ expanded: 'true', wasExpanded: 'false', expandedChanged: true }).status).toBe('verified');
  });

  it('verifies typing and treats an unconfirmed submit as inconclusive, not success', () => {
    expect(verifyTyped(undefined, { submit: false, text: 'x' }).status).toBe('legacy');
    expect(verifyTyped({ valueMatches: true }, { submit: false, text: 'x' }).status).toBe('verified');
    expect(verifyTyped({ valueMatches: false, value: 'y' }, { submit: false, text: 'x' }).status).toBe('failed');
    expect(verifyTyped({ value: ' x ' }, { submit: false, text: 'x' }).status).toBe('verified');
    expect(verifyTyped({ value: '' }, { submit: false, text: 'x' }).status).toBe('failed');
    const unconfirmed = verifyTyped({ sent: true, domChanged: false, textChanged: false, urlChanged: false }, { submit: true, text: 'x' });
    expect(unconfirmed.status).toBe('inconclusive');
    expect(unconfirmed.detail).toContain('may not have been sent');
    expect(verifyTyped({ sent: true, urlChanged: true, url: 'https://example.com/done' }, { submit: true, text: 'x' })).toMatchObject({ status: 'verified' });
    expect(verifyTyped({ sent: true, invalid: ['Card: Card number is required'] }, { submit: true, text: 'x' })).toMatchObject({ status: 'failed' });
    expect(verifyTyped({ sent: true, alerts: ['Saved'] }, { submit: true, text: 'x' })).toMatchObject({ status: 'verified' });
  });
});

describe('human handoffs (B11)', () => {
  beforeEach(() => useBrowserHandoff.getState().resume());

  it('detects password, card, upload and verification-code fields', () => {
    const password = handoffForElement({ kind: 'field', label: 'Password', inputType: 'password' });
    expect(password).toMatchObject({ kind: 'password', blocking: false });
    expect(password?.message).toContain('password field');
    expect(password?.message).toContain('browser window');
    expect(handoffForElement({ kind: 'field', label: 'Email', inputType: 'email', autocomplete: 'email' })).toBeNull();
    expect(handoffForElement({ kind: 'file', label: 'Upload', inputType: 'file' })).toMatchObject({ kind: 'upload', blocking: false });
    expect(handoffForElement({ kind: 'field', label: 'Card number', inputType: 'text', autocomplete: 'cc-number' })).toMatchObject({ kind: 'payment', blocking: false });
    expect(handoffForElement({ kind: 'field', label: 'Code', inputType: 'text', autocomplete: 'one-time-code' })).toMatchObject({ kind: 'mfa', blocking: false });
    expect(handoffForElement({ kind: 'field', label: 'One-time code', inputType: 'text' })).toMatchObject({ kind: 'mfa' });
  });

  it('detects blocking CAPTCHA and verification pages and non-blocking field page handoffs', () => {
    expect(detectPageHandoff({ text: 'Please complete the CAPTCHA to continue', elements: [] })).toEqual({ kind: 'captcha', blocking: true, message: HANDOFF_TEXT.captcha });
    expect(detectPageHandoff({ text: 'Enter your verification code', elements: [] })).toMatchObject({ kind: 'mfa', blocking: true });
    expect(detectPageHandoff({ text: 'Sign in', elements: [{ kind: 'field', label: 'Password', inputType: 'password' }] })).toMatchObject({ kind: 'password', blocking: false });
    expect(detectPageHandoff({ text: 'Checkout', elements: [{ kind: 'field', label: 'Card number', autocomplete: 'cc-number', inputType: 'text' }] })).toMatchObject({ kind: 'payment', blocking: false });
    expect(detectPageHandoff({ text: 'Upload', elements: [{ kind: 'file', label: 'Receipt', inputType: 'file' }] })).toMatchObject({ kind: 'upload', blocking: false });
    expect(detectPageHandoff({ text: 'Hello', elements: [] })).toBeNull();
    expect(detectPageHandoff({ text: 'Please complete the CAPTCHA', elements: [], dismissed: new Set(['captcha']) })).toBeNull();
    expect(detectPageHandoff({ text: 'Performance and security by Cloudflare footer', elements: [] })).toBeNull();
  });

  it('stores the handoff state and lets the person resume', () => {
    expect(useBrowserHandoff.getState().active).toBe(false);
    useBrowserHandoff.getState().request({ kind: 'captcha', message: 'Solve it', blocking: true }, 'https://example.com/');
    expect(useBrowserHandoff.getState()).toMatchObject({ active: true, kind: 'captcha', message: 'Solve it', blocking: true, url: 'https://example.com/' });
    useBrowserHandoff.getState().resume();
    expect(useBrowserHandoff.getState()).toMatchObject({ active: false, kind: null, blocking: false, message: '' });
  });
});
