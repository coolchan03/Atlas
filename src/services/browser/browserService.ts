/**
 * The one owner of the in-app browser. The browser screen attaches its WebView as a bridge;
 * the model's browse_* tools drive the page through here. Nothing here is reactive state:
 * the screen only displays what it is told.
 */
import { PageCommand, PageReply, pageScript } from './pageScript';
import { PageElement, PageSnapshot, capText, isPasswordField, isSensitive, riskReason } from './pageSnapshot';
import { isGranted, useSiteGrants, applyAllowed } from './siteGrants';
import { forceHttps, isBlockedUrl } from '../tools/urlSafety';
import { agentActivity, STOPPED_MESSAGE } from '../agentActivity';

/** The device boundary: the WebView the browser screen provides. */
export interface BrowserBridge {
  load(url: string): void;
  run(script: string): void;
}

export type { Decision } from '../confirmChoice';
import type { Decision } from '../confirmChoice';
export type Confirm = (title: string, message: string, options: { allowSite: boolean }) => Promise<Decision>;

/** How long an element is outlined before Atlas presses or types into it, so the person can see it. */
export const HIGHLIGHT_MS = 400;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const BROWSER_TIMEOUTS = { load: 30_000, reply: 10_000 };

const NOT_OPEN = 'The browser is not open. Use browse_open with a web address to open it.';

/** A web address the browser may open: https (http is upgraded), never a private network. */
export function normalizeBrowseUrl(raw: string): string {
  const trimmed = raw.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const url = forceHttps(withScheme);
  if (!/^https:\/\//i.test(url)) throw new Error('Only web addresses (http or https) can be opened.');
  if (isBlockedUrl(url)) throw new Error('That address is on a private network, so the browser cannot open it.');
  return url;
}

/** How the person and the model name an element: its label when it has one, else its number. */
const nameOf = (el: PageElement, id: number): string => (el.label ? `"${el.label}"` : `[${id}]`);

const hostOf = (url: string): string => url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];

interface LoadWaiter { resolve: () => void; reject: (e: Error) => void }

export class BrowserService {
  private bridge: BrowserBridge | null = null;
  private queued: string | null = null;
  private loadWaiters: LoadWaiter[] = [];
  private ready = false;
  private readyWaiters: Array<() => void> = [];
  private expectingTarget = false;
  private replies = new Map<string, (reply: PageReply) => void>();
  private seq = 0;
  /** The numbered elements the model was last shown. Numbers only mean something for this page. */
  private last: PageSnapshot | null = null;
  private currentUrl = '';

  constructor() {
    // Pressing Stop ends whatever this browser is waiting for.
    agentActivity.onStop(() => this.cancelPending());
  }

  /** Whether a WebView is attached right now (the browser screen, or the hidden one). */
  isReady(): boolean {
    return this.bridge !== null;
  }

  /** Whether the attached page has finished its first load and can accept a page script. */
  isPageReady(): boolean {
    return this.bridge !== null && this.ready;
  }

  /** The hidden page Atlas uses when the person chose not to watch it. The Browser screen takes over while it is open. */
  private fallback: BrowserBridge | null = null;

  attachFallback(bridge: BrowserBridge): void {
    this.fallback = bridge;
    if (!this.bridge) this.attach(bridge);
  }

  detachFallback(bridge: BrowserBridge): void {
    if (this.fallback !== bridge) return;
    this.fallback = null;
    this.detach(bridge);
  }

  attach(bridge: BrowserBridge): void {
    this.bridge = bridge;
    this.ready = false;
    if (this.queued) {
      const url = this.queued;
      this.queued = null;
      this.expectingTarget = true;
      // Wait for the new WebView's first blank page before injecting the address, so Android does not drop it.
      void this.waitForPageReady().then(() => { if (this.bridge === bridge) bridge.load(url); });
    }
  }

  detach(bridge: BrowserBridge): void {
    if (this.bridge !== bridge) return;
    this.bridge = this.fallback;
    this.ready = false;
    this.readyWaiters = [];
    this.expectingTarget = false;
    this.last = null;
  }

  /** Called by the WebView when a page has finished loading. */
  pageLoaded(url: string): void {
    this.currentUrl = url;
    this.last = null;
    if (!this.ready) {
      this.ready = true;
      const waiting = this.readyWaiters;
      this.readyWaiters = [];
      waiting.forEach((w) => w());
    }
    // A late about:blank load from a new WebView must not count as the target page finishing.
    if (this.expectingTarget && /^about:blank\/?$/i.test(url)) return;
    const waiters = this.loadWaiters;
    this.loadWaiters = [];
    waiters.forEach((w) => w.resolve());
  }

  /** Called by the WebView with each message a page script posts. */
  receive(raw: string): void {
    let reply: PageReply;
    try { reply = JSON.parse(raw) as PageReply; } catch { return; }
    if (reply.atlas !== 'browser' || !reply.requestId) return;
    const done = this.replies.get(reply.requestId);
    if (done) {
      this.replies.delete(reply.requestId);
      done(reply);
    }
  }

  async open(url: string, requestOpen: (url: string) => void): Promise<PageSnapshot> {
    if (!this.bridge) {
      // The screen that owns the WebView is not mounted yet; attach() loads the queued address once its page is ready.
      this.queued = url;
      const loaded = this.waitForLoad();
      try { requestOpen(url); } catch (e) { this.queued = null; throw e; }
      await loaded;
      this.expectingTarget = false;
      return this.snapshot();
    }
    await this.waitForPageReady();
    const loadOnce = async (): Promise<void> => {
      const bridge = this.bridge;
      if (!bridge) throw new Error(NOT_OPEN);
      this.expectingTarget = true;
      const loaded = this.waitForLoad();
      bridge.load(url);
      await loaded;
    };
    try {
      await loadOnce();
    } catch (e) {
      // A script injected just as the WebView starts can be lost. Try the address once more before giving up.
      if (!this.bridge) throw e;
      try {
        await loadOnce();
      } finally {
        this.expectingTarget = false;
      }
    }
    this.expectingTarget = false;
    return this.snapshot();
  }

  /** Waits a short time for the attached WebView's first page; older WebViews may never report about:blank. */
  private waitForPageReady(ms = 4000): Promise<void> {
    if (this.ready || !this.bridge) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const finish = () => { clearTimeout(timer); this.readyWaiters = this.readyWaiters.filter((w) => w !== finish); resolve(); };
      const timer = setTimeout(finish, ms);
      this.readyWaiters.push(finish);
    });
  }

  async read(): Promise<PageSnapshot> {
    return this.snapshot();
  }

  async click(id: number, confirm: Confirm): Promise<string> {
    const el = this.elementFor(id);
    const name = nameOf(el, id);
    if (!(await this.review({ id, el, action: 'click', risk: riskReason(el, 'click') }, confirm))) return 'The person did not allow it. Nothing was pressed.';
    this.failIfNotDone(await this.ask({ op: 'click', id }), name);
    return `Pressed ${name}. Call browse_read to see the page now.`;
  }

  async type(target: { id: number; text: string; submit: boolean }, confirm: Confirm): Promise<string> {
    const { id, text, submit } = target;
    const el = this.elementFor(id);
    const name = nameOf(el, id);
    if (isPasswordField(el)) return 'That is a password field. The person types passwords in the browser window themselves. Ask them to type it, then carry on.';
    const action = submit ? 'submit' : 'click';
    if (!(await this.review({ id, el, action, risk: submit ? riskReason(el, 'submit') : null }, confirm))) return 'The person did not allow it. Nothing was typed or sent.';
    this.failIfNotDone(await this.ask({ op: 'type', id, text, submit }), name);
    return submit
      ? `Typed into ${name} and sent the form. Call browse_read to see the result.`
      : `Typed into ${name}. Carry on with the next field, or call browse_read to see the page.`;
  }

  /** Scrolls the page up or down by a number of pixels. */
  async scroll(direction: 'up' | 'down', amount: number): Promise<string> {
    const pixels = Math.max(100, Math.min(3000, Math.round(Number(amount) || 700)));
    this.failIfNotDone(await this.ask({ op: 'scroll', direction, amount: pixels }), 'the scroll');
    return `Scrolled ${direction} ${pixels} pixels. Call browse_read to see the page now.`;
  }

  /** Goes back one page in the browser history. */
  async back(): Promise<string> {
    this.failIfNotDone(await this.ask({ op: 'back' }), 'going back');
    return 'Went back one page. Call browse_read to see the page now.';
  }

  /** Presses a key on the focused field (for example Enter or Tab). */
  async pressKey(key: string): Promise<string> {
    const allowed = ['Enter', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace', 'Space'];
    const chosen = allowed.find((k) => k.toLowerCase() === key.trim().toLowerCase());
    if (!chosen) throw new Error(`Atlantis can press ${allowed.join(', ')}.`);
    this.failIfNotDone(await this.ask({ op: 'key', key: chosen === 'Space' ? ' ' : chosen }), `the ${chosen} key`);
    return `Pressed ${chosen}. Call browse_read to see the page now.`;
  }

  /**
   * Shows the element first, then decides whether Atlas may act on it. The outline stays on while the person decides,
   * and is removed once the decision is made.
   */
  private async review(press: { id: number; el: PageElement; action: 'click' | 'submit'; risk: string | null }, confirm: Confirm): Promise<boolean> {
    const { id, el, action, risk } = press;
    await this.ask({ op: 'highlight', id });
    await pause(HIGHLIGHT_MS);
    try {
      return risk ? await this.allowed({ el, action, risk }, confirm) : true;
    } finally {
      await this.ask({ op: 'clear' }).catch(() => undefined);
    }
  }

  /** Whether the person lets this press through: a routine press on a granted site does, anything else asks. */
  private async allowed(press: { el: PageElement; action: 'click' | 'submit'; risk: string }, confirm: Confirm): Promise<boolean> {
    const { el, action, risk } = press;
    const host = hostOf(this.currentUrl);
    const sensitive = isSensitive(el, action);
    if (!sensitive && isGranted(host)) return true;
    if (applyAllowed(host, el.label, isPasswordField(el))) { useSiteGrants.getState().noteSubmission(host, risk); return true; }
    const decision = await confirm(
      'Let Atlantis continue?',
      `Atlantis wants to ${risk} on ${host || 'the page you are on'}.\n\nOnly allow this if you asked for it.`,
      { allowSite: !sensitive && host !== '' },
    );
    if (decision === 'site' && !sensitive && host) useSiteGrants.getState().grant(host);
    return decision !== 'deny';
  }

  /** Test seam: drop everything back to a closed browser. */
  reset(): void {
    this.bridge = null;
    this.queued = null;
    this.loadWaiters = [];
    this.readyWaiters.forEach((w) => w());
    this.readyWaiters = [];
    this.ready = false;
    this.expectingTarget = false;
    this.replies.clear();
    this.last = null;
    this.currentUrl = '';
  }

  private async snapshot(): Promise<PageSnapshot> {
    const reply = await this.ask({ op: 'snapshot' });
    if (!reply.snapshot) throw new Error('The page did not answer. Call browse_read again.');
    const snap: PageSnapshot = {
      url: reply.snapshot.url || this.currentUrl,
      title: reply.snapshot.title,
      text: capText(reply.snapshot.text),
      elements: reply.snapshot.elements as PageElement[],
    };
    this.last = snap;
    this.currentUrl = snap.url;
    return snap;
  }

  private async ask(cmd: PageCommand): Promise<PageReply> {
    const bridge = this.bridge;
    if (!bridge) throw new Error(NOT_OPEN);
    const requestId = `b${++this.seq}`;
    return new Promise<PageReply>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.replies.delete(requestId);
        reject(new Error('The page did not answer in time. It may still be loading: call browse_read.'));
      }, BROWSER_TIMEOUTS.reply);
      this.replies.set(requestId, (reply) => {
        clearTimeout(timer);
        if (reply.error === 'stopped') reject(new Error(STOPPED_MESSAGE));
        else resolve(reply);
      });
      bridge.run(pageScript(requestId, cmd));
    });
  }

  /** Ends every command and page load in progress, as a Stop does. */
  private cancelPending(): void {
    const replies = [...this.replies.values()];
    this.replies.clear();
    replies.forEach((cb) => cb({ ok: false, error: 'stopped' }));
    const waiters = this.loadWaiters;
    this.loadWaiters = [];
    waiters.forEach((w) => w.reject(new Error(STOPPED_MESSAGE)));
  }

  private waitForLoad(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const waiter: LoadWaiter = {
        resolve: () => { clearTimeout(timer); resolve(); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      };
      const timer = setTimeout(() => {
        this.loadWaiters = this.loadWaiters.filter((w) => w !== waiter);
        reject(new Error('The page did not finish loading in time. Check the address and try again.'));
      }, BROWSER_TIMEOUTS.load);
      this.loadWaiters.push(waiter);
    });
  }

  private elementFor(id: number): PageElement {
    if (!this.last) throw new Error('Read the page first with browse_read: the numbers belong to the page you last read.');
    const el = this.last.elements.find((e) => e.id === id);
    if (!el) throw new Error(`There is no [${id}] on this page. Read the page again with browse_read.`);
    return el;
  }

  private failIfNotDone(reply: PageReply, name: string): void {
    if (reply.ok) return;
    if (reply.error === 'stale') throw new Error('The page changed, so that number is gone. Call browse_read to see the page again.');
    if (reply.error === 'password') throw new Error('That is a password field. The person types passwords in the browser window themselves.');
    throw new Error(`The page did not accept ${name}.`);
  }
}

/** The browser the person sees. */
export const browserService = new BrowserService();
/** A second, hidden browser for scheduled reads that run while no browser screen is open. Reads only. */
export const headlessBrowser = new BrowserService();
