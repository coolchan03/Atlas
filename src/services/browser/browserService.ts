/* eslint-disable max-lines -- The browser service owns reads, presses, typing by words, waiting, tabs and safe navigation in one place. */
/**
 * The one owner of the in-app browser. The browser screen attaches its WebView as a bridge;
 * the model's browse_* tools drive the page through here. Nothing here is reactive state:
 * the screen only displays what it is told.
 */
import { PageCommand, PageReply, pageScript } from './pageScript';
import { PageElement, PageElementKind, PageSnapshot, SnapshotReadOptions, capText, isPasswordField, riskForElement } from './pageSnapshot';
import { CLICK_TEXT_KINDS, ambiguousReply, pickControl } from './browserMatch';
import { actionDestination } from './actionRisk';
import { buildPageDocument } from './pageDocument';
import { isGranted, useSiteGrants, applyAllowed } from './siteGrants';
import { hostOf as siteHost, isAllowedBrowserNavigation, originOf } from '../tools/urlSafety';
import { agentActivity, STOPPED_MESSAGE } from '../agentActivity';
import { RequestSession } from './browserSession';
import { clickResultMessage, typeResultMessage } from './browserMessages';
import { HANDOFF_TEXT, HandoffKind, currentHandoff, detectPageHandoff, handoffForElement, useBrowserHandoff } from './browserHandoff';
import { applyHandoffRequest, blockedByHandoffMessage, noteHandoffRequest } from './browserServiceHandoff';
import { performVisualClick } from './browserServiceVisual';
import {
  type AllowedPress, type BrowserBridge, type Confirm, type LoadWaiter, type PressReview,
  BROWSER_TIMEOUTS, HIGHLIGHT_MS, NOT_OPEN, PRIVATE_STOP, nameOf, pause,
} from './browserServiceShared';
import { BrowserTabController, type BrowserTabInfo, type TabActiveState } from './browserTabs';
import { captureVisual, locateVisualPoint, type BrowserScreenshot, type VisualPoint } from './browserVisual';
export type { BrowserBridge, Confirm } from './browserServiceShared';
export type { Decision } from '../confirmChoice';
export type { BrowserTabInfo } from './browserTabs';
export type { BrowserScreenshot, VisualPoint } from './browserVisual';
export { HIGHLIGHT_MS, BROWSER_TIMEOUTS } from './browserServiceShared';
export { normalizeBrowseUrl } from './browserUrl';
export class BrowserService {
  private bridge: BrowserBridge | null = null;
  private queued: string | null = null;
  private loadWaiters: LoadWaiter[] = [];
  private ready = false;
  private readyWaiters: Array<() => void> = [];
  private expectingTarget = false;
  private session: RequestSession;
  private readonly tabs: BrowserTabController;
  private readonly requireSender: boolean;
  private last: PageSnapshot | null = null;
  private currentUrl = '';
  private blocked: { url: string; reason: string } | null = null;
  /** Handoff kinds the person already handled on the current page. */
  private resumed = new Set<HandoffKind>();
  /** The hidden page Atlas uses when the person chose not to watch it. The Browser screen takes over while it is open. */
  private fallback: BrowserBridge | null = null;
  /** Visual targets already tapped on this page. A second tap of the same target needs a fresh page read. */
  private visualTaps = new Map<number, string>();
  constructor(options: { requireSender?: boolean } = {}) {
    this.requireSender = options.requireSender === true;
    this.session = new RequestSession({ requireSender: this.requireSender });
    this.tabs = new BrowserTabController({
      read: () => ({ session: this.session, last: this.last, currentUrl: this.currentUrl, blocked: this.blocked, resumed: this.resumed, ready: this.ready }),
      write: (state: TabActiveState) => { this.session = state.session; this.last = state.last; this.currentUrl = state.currentUrl; this.blocked = state.blocked; this.resumed = state.resumed; this.ready = state.ready; },
      newSession: () => new RequestSession({ requireSender: this.requireSender }),
    });
    // Pressing Stop ends whatever this browser is waiting for.
    agentActivity.onStop(() => this.cancelPending());
  }
  /** Whether a WebView is attached right now (the browser screen, or the hidden one). */
  isReady(): boolean {
    return this.bridge !== null;
  }
  /** Whether the attached page has finished its first load and can accept a page script. */
  isPageReady(): boolean {
    return this.bridge !== null && this.ready && this.blockedReason() === null;
  }
  private blockedReason(): string | null {
    return this.blocked ? this.blocked.reason : null;
  }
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
  /**
   * Called when the visible tab changes outside the browser service (the person switched, opened or closed a tab).
   * Pending page replies belong to the old tab, so they are cancelled. No reply from the old tab can resolve a new request.
   */
  tabChanged(url = ''): void {
    const pending = this.session.invalidate();
    pending.forEach((entry) => entry.resolve({ ok: false, error: 'stale' }));
    const waiters = this.loadWaiters;
    this.loadWaiters = [];
    waiters.forEach((w) => w.reject(new Error('The tab changed before the page finished loading.')));
    this.last = null;
    this.readyWaiters = [];
    this.expectingTarget = false;
    this.blocked = null;
    this.resumed.clear();
    this.visualTaps.clear();
    this.currentUrl = !url || /^about:blank\/?$/i.test(url) ? '' : url;
    this.tabs.ensure(this.bridge);
  }
  hostTabClosed(id: string): void { this.tabs.remove(id); }
  /** Called by the WebView when a page has finished loading. */
  pageLoaded(url: string): void {
    const blank = /^about:blank\/?$/i.test(url || '');
    if (!blank && !isAllowedBrowserNavigation(url || '')) {
      this.stopOnPrivate(url || 'about:blank');
      return;
    }
    const orphaned = this.session.invalidate();
    const navigated = !blank && /^https?:\/\//i.test(url || '');
    const actionOps = new Set(['click', 'type', 'key', 'back', 'wait']);
    orphaned.forEach((entry) => {
      if (navigated && actionOps.has(entry.op)) {
        entry.resolve({ ok: true, action: entry.op, navigated: true, observed: { navigated: true, urlChanged: true, url } });
      } else {
        entry.resolve({ ok: false, error: 'stale' });
      }
    });
    this.blocked = null;
    this.currentUrl = url;
    this.last = null;
    this.visualTaps.clear(); this.tabs.ensure(this.bridge);
    this.tabs.touch(url, '');
    if (!blank) {
      this.resumed.clear();
      useBrowserHandoff.getState().resume();
    }
    if (!this.ready) {
      this.ready = true;
      const waiting = this.readyWaiters;
      this.readyWaiters = [];
      waiting.forEach((w) => w());
    }
    // A late about:blank load from a new WebView must not count as the target page finishing.
    if (this.expectingTarget && blank) return;
    const waiters = this.loadWaiters;
    this.loadWaiters = [];
    waiters.forEach((w) => w.resolve());
  }
  /**
   * Called by the WebView with each message a page script posts. Returns true only for a valid reply to our request.
   * A message from a tab that is not the visible active tab is refused before it can resolve anything.
   */
  receive(raw: string, meta: { url?: string; tabId?: string } = {}): boolean {
    if (meta.tabId !== undefined) {
      const active = this.bridge?.activeTabId?.();
      if (typeof active === 'string' && active !== meta.tabId) return false;
    }
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return false; }
    const result = this.session.accept(parsed, meta.url !== undefined ? { url: meta.url } : {});
    if (!result.accepted) return false;
    result.entry.resolve(parsed as PageReply);
    return true;
  }
  /** Opens a URL in a new tab. Needs a bridge with createTab; otherwise it fails with a clear message. */
  async openTab(url: string): Promise<PageSnapshot> {
    this.blocked = null;
    await this.tabs.openTab(url, this.bridge, () => this.waitForLoad());
    return this.snapshot();
  }
  /** Shows another open tab. */
  async switchTab(id: string): Promise<BrowserTabInfo[]> {
    await this.tabs.switchTab(id, this.bridge);
    return this.listTabs();
  }
  /** Closes a tab and cleans up its state. */
  async closeTab(id: string): Promise<BrowserTabInfo[]> {
    await this.tabs.closeTab(id, this.bridge);
    return this.listTabs();
  }
  /** Lists tabs and which one is active. */
  listTabs(): BrowserTabInfo[] {
    return this.tabs.list();
  }
  /** Captures the page for the visual fallback. Throws a clear message when the bridge cannot take screenshots. */
  async captureScreenshot(): Promise<BrowserScreenshot> {
    return captureVisual(this.bridge);
  }
  /** Finds a control by its visible words in a screenshot; null when unavailable or not found. */
  async visualLocate(query: string): Promise<VisualPoint | null> {
    return locateVisualPoint(this.bridge, query);
  }
  async open(url: string, requestOpen: (url: string) => void): Promise<PageSnapshot> {
    this.blocked = null;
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
      const reason = this.blockedReason();
      if (reason) throw new Error(reason);
      if (!this.bridge) throw e;
      // A script injected just as the WebView starts can be lost. Try the address once more before giving up.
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
  /** Reads the page. Optional page or find arguments page through long text and locate off-screen controls. */
  async read(options: SnapshotReadOptions = {}): Promise<PageSnapshot> {
    const snap = await this.snapshot();
    const find = (options.find ?? '').trim();
    if (find) await this.locateElement(find, snap);
    return snap;
  }
  private async locateElement(find: string, snap: PageSnapshot): Promise<void> {
    const reply = await this.ask({ op: 'find', text: find });
    if (reply.ok && reply.found && reply.element) {
      const found = reply.element;
      const at = snap.elements.findIndex((el) => el.id === found.id);
      if (at >= 0) snap.elements[at] = found;
      else snap.elements.push(found);
      this.last = snap;
      return;
    }
    // DOM pass could not resolve the control: ask the host to find it in a screenshot and tap its coordinates.
    const point = await locateVisualPoint(this.bridge, find);
    if (!point) return;
    const id = snap.elements.reduce((max, el) => Math.max(max, el.id), 0) + 1;
    snap.elements.push({ id, kind: 'button', label: find, inViewport: true, visualTarget: point });
    this.last = snap;
  }
  async click(id: number, confirm: Confirm): Promise<string> {
    const el = this.elementFor(id);
    if (el.visualTarget) return this.visualClick(el, el.visualTarget, confirm);
    const name = nameOf(el, id);
    const blocked = blockedByHandoffMessage();
    if (blocked) return blocked;
    const need = handoffForElement(el);
    if (need) { noteHandoffRequest(need, this.currentUrl); return need.message; }
    const risk = riskForElement(el, 'click');
    const review: PressReview = { id, el, action: 'click', risk: risk.reason, sensitive: risk.sensitive, neverAuto: risk.neverAuto };
    if (!(await this.review(review, confirm))) return 'The person did not allow it. Nothing was pressed.';
    const reply = await this.ask({ op: 'click', id });
    this.failIfNotDone(reply, name);
    return clickResultMessage(name, reply);
  }
  /**
   * Finds visible controls by their words on the open page and keeps them in the last snapshot under their numbers,
   * so a press or fill by words goes through the same review, handoff and risk checks as a press by number.
   */
  private async findControls(text: string, kind?: PageElementKind): Promise<{ matches: PageElement[]; total: number }> {
    const query = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!query) throw new Error('Give the words of the control to find.');
    const reply = await this.ask({ op: 'find_all', text: query, ...(kind ? { kind } : {}) });
    if (!reply.ok) throw new Error('The page did not answer. Call browse_read and try again.');
    const matches = Array.isArray(reply.matches) ? reply.matches : [];
    const total = typeof reply.totalMatches === 'number' && reply.totalMatches >= matches.length ? reply.totalMatches : matches.length;
    if (matches.length) {
      if (this.last) {
        for (const match of matches) {
          const at = this.last.elements.findIndex((el) => el.id === match.id);
          if (at >= 0) this.last.elements[at] = match; else this.last.elements.push(match);
        }
      } else {
        this.last = { url: this.currentUrl, title: '', text: '', elements: [...matches] };
      }
    }
    return { matches, total };
  }
  /** Presses the one visible button, link, tab or menu item whose words match; ambiguous matches press nothing. */
  async clickByText(text: string, kind: PageElementKind | undefined, confirm: Confirm): Promise<string> {
    const query = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!query) throw new Error('Give the words of the button or link to press, for example "Sign in".');
    const wantKind = kind;
    const { matches, total } = await this.findControls(query, wantKind);
    const candidates = wantKind ? matches : matches.filter((el) => CLICK_TEXT_KINDS.includes(el.kind));
    const hidden = matches.length - candidates.length;
    if (!candidates.length) {
      return `No visible ${wantKind ?? 'button, link or control'} matches "${query}". Call browse_read to see the page, or scroll and try again.`;
    }
    const pick = pickControl(candidates, query);
    if (pick.kind === 'many') {
      return ambiguousReply(query, pick.matches, { what: wantKind ?? 'button, link or control', total: Math.max(0, total - hidden), nextTool: 'browse_click' });
    }
    if (pick.kind !== 'one') return `No visible ${wantKind ?? 'control'} matches "${query}".`;
    return this.click(pick.el.id, confirm);
  }
  /** Types into the one visible text field whose label matches; ambiguous matches type nothing. */
  async typeByLabel(field: { label: string; text: string; submit: boolean }, confirm: Confirm): Promise<string> {
    const query = String(field.label ?? '').replace(/\s+/g, ' ').trim();
    if (!query) throw new Error('Give the label of the field to fill, for example "Email".');
    const { matches, total } = await this.findControls(query, 'field');
    if (!matches.length) {
      return `No visible text field matches "${query}". Call browse_read to see the fields on the page.`;
    }
    const pick = pickControl(matches, query);
    if (pick.kind === 'many') {
      return ambiguousReply(query, pick.matches, { what: 'field', total, nextTool: 'browse_type' });
    }
    if (pick.kind !== 'one') return `No visible text field matches "${query}".`;
    return this.type({ id: pick.el.id, text: field.text, submit: field.submit }, confirm);
  }
  /** Waits inside the page (bounded to 8 seconds) until the given words appear and/or the address changes. */
  async waitFor(target: { text?: string; urlContains?: string; timeoutMs?: number }): Promise<string> {
    const text = String(target.text ?? '').replace(/\s+/g, ' ').trim();
    const urlContains = String(target.urlContains ?? '').trim();
    if (!text && !urlContains) throw new Error('Say what to wait for: some words on the page or part of the web address.');
    const asked = Number(target.timeoutMs);
    const ms = Math.max(300, Math.min(8000, Number.isFinite(asked) && asked > 0 ? Math.round(asked) : 5000));
    const reply = await this.ask({ op: 'wait', text, urlContains, timeoutMs: ms });
    if (reply.navigated) return 'The page changed while waiting. Call browse_read to see the page now.';
    this.failIfNotDone(reply, 'the wait');
    const rawWaited = Number(reply.waitedMs);
    const waited = Number.isFinite(rawWaited) && rawWaited >= 0 ? Math.round(rawWaited) : ms;
    const what = [text ? `the text "${text}"` : '', urlContains ? `an address containing "${urlContains}"` : ''].filter(Boolean).join(' and ');
    if (reply.found) return `Waited ${waited} ms: found ${what}. Call browse_read to see the page now.`;
    return `Waited ${waited} ms: ${what} did not appear. The page may still be loading: call browse_wait again, or browse_read to check.`;
  }
  async type(target: { id: number; text: string; submit: boolean }, confirm: Confirm): Promise<string> {
    const { id, text, submit } = target;
    const el = this.elementFor(id);
    const name = nameOf(el, id);
    const blocked = blockedByHandoffMessage();
    if (blocked) return blocked;
    const need = handoffForElement(el);
    if (need) { noteHandoffRequest(need, this.currentUrl); return need.message; }
    if (isPasswordField(el)) return HANDOFF_TEXT.passwordElement;
    if (submit) {
      const review: PressReview = { id, el, action: 'submit', risk: 'submit this form', sensitive: true, neverAuto: true };
      if (!(await this.review(review, confirm))) return 'The person did not allow it. Nothing was typed or sent.';
    }
    const reply = await this.ask({ op: 'type', id, text, submit });
    this.failIfNotDone(reply, name);
    return typeResultMessage(name, reply, { submit, text });
  }
  /** Scrolls the page up or down by a number of pixels. */
  async scroll(direction: 'up' | 'down', amount: number): Promise<string> {
    const pixels = Math.max(100, Math.min(3000, Math.round(Number(amount) || 700)));
    const reply = await this.ask({ op: 'scroll', direction, amount: pixels });
    this.failIfNotDone(reply, 'the scroll');
    return `Scrolled ${direction} ${pixels} pixels. Call browse_read to see the page now.`;
  }
  /** Goes back one page in the browser history. */
  async back(): Promise<string> {
    const reply = await this.ask({ op: 'back' });
    this.failIfNotDone(reply, 'going back');
    return 'Went back one page. Call browse_read to see the page now.';
  }
  /** Presses a key on the focused field (for example Enter or Tab), after the person allows it. */
  async pressKey(key: string, confirm?: Confirm): Promise<string> {
    const allowed = ['Enter', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace', 'Space'];
    const chosen = allowed.find((k) => k.toLowerCase() === key.trim().toLowerCase());
    if (!chosen) throw new Error(`Atlantis can press ${allowed.join(', ')}.`);
    const blocked = blockedByHandoffMessage();
    if (blocked && chosen !== 'Escape') return blocked;
    if (confirm) {
      const destination = siteHost(this.currentUrl) || 'the page you are on';
      const decision = await confirm(
        'Let Atlantis press a key?',
        `Atlantis wants to press ${chosen} on ${destination}.\nPage: ${this.currentUrl || destination}\n\nA key can submit a form or change the page. Allow it only if you asked for it.`,
        { allowSite: false },
      );
      if (decision === 'deny') return `The person said no, so the ${chosen} key was not pressed.`;
    }
    const reply = await this.ask({ op: 'key', key: chosen === 'Space' ? ' ' : chosen });
    this.failIfNotDone(reply, `the ${chosen} key`);
    return `Pressed ${chosen}. Call browse_read to see the page now.`;
  }
  /** The person takes the page over: Atlantis stops clicking and typing until they hand it back. */
  takeOver(): void {
    useBrowserHandoff.getState().request({ kind: 'takeover', blocking: true, message: 'You are in control of this page. Atlantis will not click or type until you hand it back.' });
  }
  /** The person finished a handoff step (password, code, CAPTCHA, upload or payment). Continue on the same page. */
  resumeHandoff(): string {
    const state = useBrowserHandoff.getState();
    if (state.kind) this.resumed.add(state.kind);
    useBrowserHandoff.getState().resume();
    return 'Handoff cleared. Atlantis can continue on this page. Call browse_read to check the page before the next action.';
  }
  /**
   * Shows the element first, then decides whether Atlas may act on it. The outline stays on while the person decides,
   * and is removed once the decision is made.
   */
  private async review(press: PressReview, confirm: Confirm): Promise<boolean> {
    const { id, risk } = press;
    const visual = !!press.el.visualTarget;
    if (!visual) await this.ask({ op: 'highlight', id });
    await pause(HIGHLIGHT_MS);
    try {
      if (!risk) return true;
      const allowed: AllowedPress = { el: press.el, risk, sensitive: press.sensitive, neverAuto: press.neverAuto };
      return await this.allowedPress(allowed, confirm);
    } finally {
      if (!visual) await this.ask({ op: 'clear' }).catch(() => undefined);
    }
  }
  /** Screenshot-backed click: always asks the person, then taps the coordinates once. */
  private async visualClick(el: PageElement, point: VisualPoint, confirm: Confirm): Promise<string> {
    const tapKey = `${this.currentUrl}|${el.id}|${Math.round(point.x)},${Math.round(point.y)}`;
    return performVisualClick({
      bridge: this.bridge, el, point, name: nameOf(el, el.id), currentUrl: this.currentUrl,
      alreadyTapped: this.visualTaps.get(el.id) === tapKey,
      review: (press, ask) => this.review(press, ask),
      markTapped: () => { this.visualTaps.set(el.id, tapKey); },
    }, confirm);
  }
  /** Whether the person lets this press through: routine on a granted site does; risky or ungranted presses ask. */
  private async allowedPress(press: AllowedPress, confirm: Confirm): Promise<boolean> {
    const { el, risk, sensitive, neverAuto } = press;
    const host = siteHost(this.currentUrl) || '';
    // A site grant covers routine presses only. A submit or apply button always needs the apply switch or a fresh yes.
    const submitLike = risk === 'submit this form' || /\b(submit|apply|send application|submit application)\b/i.test(el.label || '');
    if (!sensitive && !submitLike && isGranted(host)) return true;
    if (!neverAuto && applyAllowed(host, el.label, isPasswordField(el))) {
      useSiteGrants.getState().noteSubmission(host, risk);
      return true;
    }
    const destination = actionDestination(el);
    const destinationLine = destination ? `\nDestination: ${destination}` : '';
    const decision = await confirm(
      'Let Atlantis continue?',
      `Atlantis wants to ${risk} on ${host || 'the page you are on'}.${destinationLine}\nPage: ${this.currentUrl || host}\n\nOnly allow this if you asked for it.`,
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
    this.session = new RequestSession({ requireSender: this.requireSender });
    this.tabs.clear();
    this.last = null;
    this.currentUrl = '';
    this.blocked = null;
    this.resumed.clear();
    this.visualTaps.clear();
    useBrowserHandoff.getState().resume();
  }
  private async snapshot(): Promise<PageSnapshot> {
    const reply = await this.ask({ op: 'snapshot' });
    if (!reply.snapshot) {
      if (reply.error === 'blocked') throw new Error(reply.message || PRIVATE_STOP);
      throw new Error('The page did not answer. Call browse_read again.');
    }
    const raw = reply.snapshot;
    const url = raw.url || this.currentUrl;
    if (!/^about:blank\/?$/i.test(url) && !isAllowedBrowserNavigation(url)) {
      this.stopOnPrivate(url);
      throw new Error(this.blockedReason() ?? PRIVATE_STOP);
    }
    const elements: PageElement[] = Array.isArray(raw.elements) ? raw.elements : [];
    const document = buildPageDocument({ url, title: raw.title || '', text: raw.text || '', blocks: raw.blocks, links: raw.links });
    const detected = detectPageHandoff({ text: raw.text || '', elements, dismissed: this.resumed });
    applyHandoffRequest(detected, url);
    const snap: PageSnapshot = {
      url,
      title: raw.title || '',
      text: document.chunks[0]?.text ?? capText(raw.text || ''),
      elements,
      document,
      viewport: raw.viewport,
      totalElements: raw.totalElements,
      hiddenElements: raw.hiddenElements,
      links: document.links,
      handoff: currentHandoff(),
    };
    this.last = snap;
    this.currentUrl = url;
    this.tabs.ensure(this.bridge);
    this.tabs.touch(url, snap.title);
    return snap;
  }
  private async ask(cmd: PageCommand): Promise<PageReply> {
    const bridge = this.bridge;
    if (!bridge) throw new Error(NOT_OPEN);
    const reason = this.blockedReason();
    if (reason) throw new Error(reason);
    return new Promise<PageReply>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const entry = this.session.create(cmd.op, originOf(this.currentUrl), (reply) => {
        if (timer) clearTimeout(timer);
        if (reply.error === 'stopped') reject(new Error(STOPPED_MESSAGE));
        else resolve(reply);
      });
      timer = setTimeout(() => {
        this.session.remove(entry.id);
        reject(new Error('The page did not answer in time. It may still be loading: call browse_read.'));
      }, BROWSER_TIMEOUTS.reply);
      bridge.run(pageScript(entry.id, cmd, { epoch: entry.epoch }));
    });
  }
  private stopOnPrivate(url: string): void {
    const reason = PRIVATE_STOP;
    this.blocked = { url, reason };
    this.last = null;
    const stale = this.session.invalidate();
    stale.forEach((entry) => entry.resolve({ ok: false, error: 'blocked', message: reason }));
    const waiters = this.loadWaiters;
    this.loadWaiters = [];
    waiters.forEach((w) => w.reject(new Error(reason)));
  }
  /** Ends every command and page load in progress, as a Stop does. */
  private cancelPending(): void {
    const pending = this.session.invalidate();
    pending.forEach((entry) => entry.resolve({ ok: false, error: 'stopped' }));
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
    if (reply.error === 'password') throw new Error(HANDOFF_TEXT.passwordElement);
    if (reply.error === 'handoff') throw new Error(HANDOFF_TEXT.upload);
    if (reply.error === 'payment') throw new Error(HANDOFF_TEXT.payment);
    if (reply.error === 'blocked') throw new Error(reply.message || PRIVATE_STOP);
    throw new Error(`The page did not accept ${name}.`);
  }
}
/** The browser the person sees. */
export const browserService = new BrowserService();
/** A second, hidden browser for scheduled reads that run while no browser screen is open. Reads only. */
export const headlessBrowser = new BrowserService();
