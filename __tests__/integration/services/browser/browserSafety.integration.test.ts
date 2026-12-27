import { BrowserService, normalizeBrowseUrl, type Confirm } from '../../../../src/services/browser/browserService';
import { formatSnapshot, type PageElement } from '../../../../src/services/browser/pageSnapshot';
import { useBrowserHandoff } from '../../../../src/services/browser/browserHandoff';
import { useSiteGrants } from '../../../../src/services/browser/siteGrants';

interface Sent { script: string; id: string; op: string; epoch: number }

interface SnapshotLike {
  url: string;
  title: string;
  text: string;
  elements: PageElement[];
  blocks?: Array<{ type: string; text: string; level?: number }>;
  links?: Array<{ text: string; url: string }>;
  viewport?: { scrollY: number; height: number; width: number; scrollHeight: number };
  totalElements?: number;
  hiddenElements?: number;
}

interface HarnessOptions {
  snapshot?: () => SnapshotLike;
  onOp?: (op: string, script: string) => Record<string, unknown> | undefined;
  defer?: string[];
  loadUrl?: (url: string) => string;
}

const allowOnce: Confirm = async () => 'once';
const waitFor = async (predicate: () => boolean, ms = 3000): Promise<void> => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (predicate()) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Condition was not met in time');
};

function makeHarness(options: HarnessOptions = {}) {
  const svc = new BrowserService();
  const sent: Sent[] = [];
  let origin = 'https://shop.example.com';
  const buildBody = (op: string, script: string): Record<string, unknown> => {
    const custom = options.onOp?.(op, script);
    if (custom) return custom;
    if (op === 'snapshot') {
      const snap = options.snapshot ? options.snapshot() : { url: `${origin}/checkout`, title: 'Checkout', text: 'Your order total is $42.', elements: [] };
      return { ok: true, snapshot: snap };
    }
    return { ok: true };
  };
  const bridge = {
    load: (url: string) => {
      const target = options.loadUrl ? options.loadUrl(url) : url;
      origin = target.replace(/^(https?:\/\/[^/]+).*$/, '$1');
      setTimeout(() => svc.pageLoaded(target), 0);
    },
    run: (script: string) => {
      const id = /var REQ = "([^"]+)"/.exec(script)?.[1] ?? '';
      const op = /var OP = "([^"]+)"/.exec(script)?.[1] ?? '';
      const epoch = Number(/var EPOCH = (\d+)/.exec(script)?.[1] ?? 0);
      sent.push({ script, id, op, epoch });
      if ((options.defer ?? []).includes(op)) return;
      const body = buildBody(op, script);
      const reply = { atlas: 'browser', requestId: id, action: op, epoch, origin, ...body };
      setTimeout(() => svc.receive(JSON.stringify(reply)), 0);
    },
  };
  svc.attach(bridge);
  svc.pageLoaded('about:blank');
  return { svc, sent, open: (url = 'https://shop.example.com/checkout') => svc.open(url, () => undefined) };
}

beforeEach(() => {
  useBrowserHandoff.getState().resume();
  useSiteGrants.setState({ sites: {}, applySites: {}, submissions: [] });
});

describe('browser agent safety and discovery (B03/B04/B07/B08/B11/D04)', () => {
  it('B03/B04: pages are read in cited parts and an off-screen control is found by name', async () => {
    const filler = Array.from({ length: 65 }, (_, i) => `Clause ${i + 1}: routine terms with several words so that the later clause sits far down the page.`).join('\n\n');
    const snapshot = (): SnapshotLike => ({
      url: 'https://shop.example.com/terms',
      title: 'Terms',
      text: `${filler}\n\nThe hidden clause code is HIDDEN-CLAUSE-7781.`,
      elements: [{ id: 1, kind: 'link', label: 'Home', href: 'https://shop.example.com/home' }],
      hiddenElements: 12,
    });
    const h = makeHarness({
      snapshot,
      onOp: (op) => (op === 'find' ? { ok: true, found: true, element: { id: 42, kind: 'button', label: 'Save at bottom', inputType: 'button', inViewport: true } } : undefined),
    });
    const page = await h.open('https://shop.example.com/terms');
    expect((page.document?.chunks.length ?? 0)).toBeGreaterThan(1);
    const first = formatSnapshot(await h.svc.read());
    expect(first).toContain(`part 1 of ${page.document?.chunks.length}`);
    expect(first).not.toContain('HIDDEN-CLAUSE-7781');
    expect(first).toContain('12 more not listed');
    const foundText = formatSnapshot(await h.svc.read({ find: 'HIDDEN-CLAUSE-7781' }), { find: 'HIDDEN-CLAUSE-7781' });
    expect(foundText).toContain('HIDDEN-CLAUSE-7781');
    expect(foundText).toContain('Source: https://shop.example.com/terms');
    const foundControl = await h.svc.read({ find: 'Save at bottom' });
    expect(foundControl.elements.some((el) => el.id === 42 && el.label === 'Save at bottom')).toBe(true);
    const rendered = formatSnapshot(foundControl, { find: 'Save at bottom' });
    expect(rendered).toContain('[42] button: Save at bottom');
    expect(rendered).toContain('Controls that match your search:');
    const findScript = h.sent.filter((s) => s.op === 'find').pop();
    expect(findScript?.script).toContain('findElement(');
    expect(findScript?.script).toContain('scrollIntoView');
    const later = formatSnapshot(foundControl, { page: 2 });
    expect(later).toContain('part 2 of');
    expect(later).toContain('Source: https://shop.example.com/terms');
  });

  it('B06: the service ignores forged, wrong-sender, wrong-action and replay replies', async () => {
    const svc = new BrowserService();
    const sent: Sent[] = [];
    svc.attach({
      load: () => undefined,
      run: (script) => {
        const id = /var REQ = "([^"]+)"/.exec(script)?.[1] ?? '';
        const epoch = Number(/var EPOCH = (\d+)/.exec(script)?.[1] ?? 0);
        sent.push({ script, id, op: 'snapshot', epoch });
      },
    });
    svc.pageLoaded('https://example.com/');
    const reading = svc.read();
    await waitFor(() => sent.length === 1);
    const { id, epoch } = sent[0];
    const good = {
      atlas: 'browser', requestId: id, action: 'snapshot', epoch, origin: 'https://example.com', ok: true,
      snapshot: { url: 'https://example.com/', title: 'Secret page', text: 'ok', elements: [] },
    };
    expect(svc.receive(JSON.stringify(good), { url: 'https://evil.example/page' })).toBe(false);
    expect(svc.receive(JSON.stringify({ ...good, origin: 'https://evil.example' }))).toBe(false);
    expect(svc.receive(JSON.stringify({ ...good, action: 'click' }))).toBe(false);
    expect(svc.receive(JSON.stringify({ ...good, epoch: epoch - 1 }))).toBe(false);
    expect(svc.receive(JSON.stringify({ ...good, requestId: 'r-guess' }))).toBe(false);
    expect(svc.receive(JSON.stringify({ atlas: 'browser', requestId: id, approved: true, ok: true }))).toBe(false);
    expect(svc.receive(JSON.stringify({ atlas: 'browser', approval: { allow: true }, requestId: id }))).toBe(false);
    expect(svc.receive('{bad json')).toBe(false);
    expect(svc.receive(JSON.stringify(good))).toBe(true);
    expect((await reading).title).toBe('Secret page');
    expect(svc.receive(JSON.stringify(good))).toBe(false);
  });

  it('B06: a new page invalidates pending replies from the old page and rotates the token', async () => {
    const svc = new BrowserService();
    const sent: Sent[] = [];
    svc.attach({
      load: () => undefined,
      run: (script) => {
        const id = /var REQ = "([^"]+)"/.exec(script)?.[1] ?? '';
        const epoch = Number(/var EPOCH = (\d+)/.exec(script)?.[1] ?? 0);
        sent.push({ script, id, op: 'snapshot', epoch });
      },
    });
    svc.pageLoaded('https://example.com/one');
    const firstRead = svc.read();
    await waitFor(() => sent.length === 1);
    const first = sent[0];
    expect(first.id).not.toMatch(/^b\d+$/);
    svc.pageLoaded('https://example.com/two');
    await expect(firstRead).rejects.toThrow('did not answer');
    expect(svc.receive(JSON.stringify({
      atlas: 'browser', requestId: first.id, action: 'snapshot', epoch: first.epoch, origin: 'https://example.com', ok: true,
      snapshot: { url: 'https://example.com/one', title: 'Old', text: 'old', elements: [] },
    }))).toBe(false);

    const secondRead = svc.read();
    await waitFor(() => sent.length === 2);
    const second = sent[1];
    expect(second.id).not.toBe(first.id);
    expect(second.epoch).toBeGreaterThan(first.epoch);
    const forTwo = { atlas: 'browser', requestId: second.id, action: 'snapshot', epoch: second.epoch, origin: 'https://example.com', ok: true, snapshot: { url: 'https://example.com/two', title: 'Two', text: 'two', elements: [] } };
    expect(svc.receive(JSON.stringify({ ...forTwo, epoch: first.epoch }))).toBe(false);
    expect(svc.receive(JSON.stringify(forTwo))).toBe(true);
    expect((await secondRead).title).toBe('Two');
  });

  it('B07: a neutral label in a payment form asks every time, even on a granted site', async () => {
    useSiteGrants.setState({ sites: { 'shop.example.com': 1 }, applySites: {}, submissions: [] });
    const button: PageElement = { id: 1, kind: 'button', label: 'Continue', inputType: 'submit', inForm: true, formAction: 'https://shop.example.com/checkout', formHasPayment: true };
    const h = makeHarness({ snapshot: () => ({ url: 'https://shop.example.com/checkout', title: 'Checkout', text: 'Total $42', elements: [button] }) });
    await h.open();
    let calls = 0;
    let lastMessage = '';
    let lastOptions: { allowSite: boolean } | null = null;
    const deny: Confirm = async (_title, message, options) => { calls += 1; lastMessage = message; lastOptions = options; return 'deny'; };
    const denied = await h.svc.click(1, deny);
    expect(denied).toContain('did not allow');
    expect(calls).toBe(1);
    expect(lastMessage).toContain('press "Continue"');
    expect(lastMessage).toContain('payment form');
    expect(lastOptions).toEqual({ allowSite: false });
    expect(h.sent.some((s) => s.op === 'click')).toBe(false);

    const allowed = await h.svc.click(1, allowOnce);
    expect(allowed).toContain('Pressed "Continue"');
    expect(h.sent.some((s) => s.op === 'click')).toBe(true);
  });

  it('B08: click results report verified, inconclusive and failed outcomes truthfully', async () => {
    let observed: Record<string, unknown> = { domChanged: false, textChanged: false, urlChanged: false };
    const link: PageElement = { id: 1, kind: 'link', label: 'Details', href: 'https://shop.example.com/details' };
    const h = makeHarness({
      snapshot: () => ({ url: 'https://shop.example.com/checkout', title: 'Checkout', text: 'Page text', elements: [link] }),
      onOp: (op) => (op === 'click' ? { ok: true, observed } : undefined),
    });
    await h.open();
    const inconclusive = await h.svc.click(1, allowOnce);
    expect(inconclusive).toContain('Could not confirm that pressing "Details" worked');
    expect(inconclusive).toContain('did not change');
    expect(inconclusive).not.toMatch(/^Pressed/);

    observed = { invalid: ['Card number: Card number is required'] };
    const failed = await h.svc.click(1, allowOnce);
    expect(failed).toContain('Pressing "Details" failed');
    expect(failed).toContain('Card number is required');
    expect(failed).not.toMatch(/^Pressed/);

    observed = { urlChanged: true, url: 'https://shop.example.com/details' };
    const ok = await h.svc.click(1, allowOnce);
    expect(ok).toContain('Pressed "Details". The page went to https://shop.example.com/details.');
  });

  it('B08: typing and submitting are verified and never reported as sent when unconfirmed', async () => {
    let observed: Record<string, unknown> = { valueMatches: true, value: 'me@example.com' };
    const field: PageElement = { id: 1, kind: 'field', label: 'Email', inputType: 'email' };
    const h = makeHarness({
      snapshot: () => ({ url: 'https://shop.example.com/form', title: 'Form', text: 'Contact us', elements: [field] }),
      onOp: (op) => (op === 'type' ? { ok: true, observed } : undefined),
    });
    await h.open('https://shop.example.com/form');
    let result = await h.svc.type({ id: 1, text: 'me@example.com', submit: false }, allowOnce);
    expect(result).toContain('Typed into "Email". The field holds the text.');

    observed = { valueMatches: false, value: 'wrong' };
    result = await h.svc.type({ id: 1, text: 'me@example.com', submit: false }, allowOnce);
    expect(result).toContain('Typing into "Email" failed: The field does not hold the text.');

    observed = { sent: true, domChanged: false, textChanged: false, urlChanged: false, invalid: [] };
    result = await h.svc.type({ id: 1, text: 'me@example.com', submit: true }, allowOnce);
    expect(result).toContain('could not confirm it was sent');
    expect(result).not.toContain('and sent the form.');

    observed = { sent: true, urlChanged: true, url: 'https://shop.example.com/thanks' };
    result = await h.svc.type({ id: 1, text: 'me@example.com', submit: true }, allowOnce);
    expect(result).toContain('Typed into "Email" and sent the form. The form was sent. The page went to https://shop.example.com/thanks.');

    observed = { sent: true, invalid: ['Email: Email is required'] };
    result = await h.svc.type({ id: 1, text: 'me@example.com', submit: true }, allowOnce);
    expect(result).toContain('sending the form failed');
    expect(result).toContain('Email is required');
  });

  it('B08: a navigation after a click counts as a verified page change', async () => {
    const link: PageElement = { id: 1, kind: 'link', label: 'Next', href: 'https://shop.example.com/next' };
    const h = makeHarness({
      snapshot: () => ({ url: 'https://shop.example.com/start', title: 'Start', text: 'Start page', elements: [link] }),
      defer: ['click'],
    });
    await h.open('https://shop.example.com/start');
    const clicking = h.svc.click(1, allowOnce);
    await waitFor(() => h.sent.some((s) => s.op === 'click'));
    h.svc.pageLoaded('https://shop.example.com/next');
    const result = await clicking;
    expect(result).toContain('Pressed "Next". The page went to https://shop.example.com/next.');
  });

  it('B11: a CAPTCHA blocks actions until the person resumes, then stays dismissed until the page changes', async () => {
    const button: PageElement = { id: 1, kind: 'button', label: 'Continue', inputType: 'submit' };
    const snapshot = (): SnapshotLike => ({ url: 'https://shop.example.com/checkout', title: 'Checkout', text: 'Please complete the CAPTCHA to continue.', elements: [button] });
    const h = makeHarness({ snapshot });
    await h.open();
    expect(useBrowserHandoff.getState()).toMatchObject({ active: true, kind: 'captcha', blocking: true });
    const blockedResult = await h.svc.click(1, allowOnce);
    expect(blockedResult).toContain('Waiting for the person');
    expect(blockedResult).toContain('CAPTCHA');
    expect(blockedResult).toContain('browse_resume');
    expect(h.sent.some((s) => s.op === 'click')).toBe(false);
    const shown = formatSnapshot(await h.svc.read());
    expect(shown).toContain('Handoff:');

    expect(h.svc.resumeHandoff()).toContain('Handoff cleared');
    expect(useBrowserHandoff.getState().active).toBe(false);
    const allowed = await h.svc.click(1, allowOnce);
    expect(allowed).toContain('Pressed "Continue"');
    expect(h.sent.some((s) => s.op === 'click')).toBe(true);

    const after = await h.svc.read();
    expect(useBrowserHandoff.getState().active).toBe(false);
    expect(after.handoff).toBeUndefined();
    const again = await h.open('https://shop.example.com/checkout');
    expect(useBrowserHandoff.getState()).toMatchObject({ active: true, kind: 'captcha', blocking: true });
    expect(again.handoff?.active).toBe(true);
  });

  it('B11: password, upload and payment fields are handed to the person and never typed into', async () => {
    const elements: PageElement[] = [
      { id: 1, kind: 'field', label: 'Password', inputType: 'password' },
      { id: 2, kind: 'file', label: 'Upload receipt', inputType: 'file' },
      { id: 3, kind: 'field', label: 'Card number', inputType: 'text', autocomplete: 'cc-number' },
    ];
    const h = makeHarness({ snapshot: () => ({ url: 'https://shop.example.com/pay', title: 'Pay', text: 'Pay your invoice', elements }) });
    await h.open('https://shop.example.com/pay');
    expect(useBrowserHandoff.getState().blocking).toBe(false);
    const password = await h.svc.type({ id: 1, text: 'hunter2', submit: false }, allowOnce);
    expect(password).toContain('password field');
    expect(useBrowserHandoff.getState().kind).toBe('password');
    const upload = await h.svc.click(2, allowOnce);
    expect(upload).toContain('File upload field');
    expect(upload).toContain('browse_resume');
    expect(useBrowserHandoff.getState().kind).toBe('upload');
    const card = await h.svc.type({ id: 3, text: '4111111111111111', submit: false }, allowOnce);
    expect(card).toContain('Payment card field');
    expect(useBrowserHandoff.getState().kind).toBe('payment');
    expect(h.sent.some((s) => s.op === 'type')).toBe(false);
    expect(h.sent.some((s) => s.op === 'click')).toBe(false);
  });

  it('B11: a non-blocking password handoff does not stop routine typing into other fields', async () => {
    const elements: PageElement[] = [
      { id: 1, kind: 'field', label: 'Password', inputType: 'password' },
      { id: 2, kind: 'field', label: 'Email', inputType: 'email' },
    ];
    const h = makeHarness({
      snapshot: () => ({ url: 'https://shop.example.com/login', title: 'Sign in', text: 'Sign in to your account', elements }),
      onOp: (op) => (op === 'type' ? { ok: true, observed: { valueMatches: true, value: 'me@example.com' } } : undefined),
    });
    await h.open('https://shop.example.com/login');
    expect(useBrowserHandoff.getState()).toMatchObject({ active: true, kind: 'password', blocking: false });
    const result = await h.svc.type({ id: 2, text: 'me@example.com', submit: false }, allowOnce);
    expect(result).toContain('Typed into "Email". The field holds the text.');
    expect(h.sent.some((s) => s.op === 'type')).toBe(true);
  });

  it('D04: the browser refuses private addresses from a redirect and from a page reply', async () => {
    const redirected = makeHarness({ loadUrl: () => 'http://127.0.0.1/admin' });
    await expect(redirected.open('https://public.example/start')).rejects.toThrow('private or local network');
    expect(redirected.svc.isPageReady()).toBe(false);
    await expect(redirected.svc.read()).rejects.toThrow('private or local network');

    const sneaky = makeHarness({
      snapshot: () => ({ url: 'http://192.168.1.1/router', title: 'Router', text: 'Admin', elements: [] }),
    });
    await expect(sneaky.open('https://public.example/start')).rejects.toThrow('private or local network');
    expect(sneaky.svc.isPageReady()).toBe(false);

    expect(() => normalizeBrowseUrl('http://10.0.0.1/')).toThrow('private network');
    expect(() => normalizeBrowseUrl('file:///etc/passwd')).toThrow('Only web addresses');
    expect(normalizeBrowseUrl('shop.example.com/checkout')).toBe('https://shop.example.com/checkout');
  });
});
