/** Per-tab browser state book, active tab switching, and lifecycle cleanup for BrowserService. */
import type { HandoffKind } from './browserHandoff';
import type { PageSnapshot } from './pageSnapshot';
import type { BrowserBridge } from './browserServiceShared';
import { RequestSession } from './browserSession';

export interface BrowserTabInfo { id: string; url: string; title: string; active: boolean }

export interface TabActiveState {
  session: RequestSession;
  last: PageSnapshot | null;
  currentUrl: string;
  blocked: { url: string; reason: string } | null;
  resumed: Set<HandoffKind>;
  ready: boolean;
}

interface TabRecord extends TabActiveState { id: string; url: string; title: string }

export interface TabStateAccess {
  read(): TabActiveState;
  write(state: TabActiveState): void;
  newSession(): RequestSession;
}

const TAB_UNAVAILABLE = 'This browser view cannot keep more than one tab open. Ask the person to open a new browser tab or use the current tab.';
const SWITCH_UNAVAILABLE = 'This browser view cannot switch tabs. Ask the person to use the browser window.';
const CLOSE_UNAVAILABLE = 'This browser view cannot close tabs. Ask the person to close it in the browser window.';

function emptyState(access: TabStateAccess): TabActiveState {
  return { session: access.newSession(), last: null, currentUrl: '', blocked: null, resumed: new Set<HandoffKind>(), ready: false };
}

function stalePending(state: TabActiveState): void {
  state.session.invalidate().forEach((entry) => entry.resolve({ ok: false, error: 'stale' }));
}

/** Stores tab records and swaps them with the service's active fields. */
export class BrowserTabController {
  private tabs = new Map<string, TabRecord>();
  private activeId: string | null = null;
  private counter = 0;

  constructor(private readonly access: TabStateAccess) {}

  get active(): string | null { return this.activeId; }

  /** Ensures the current page belongs to a tab and follows the host's visible tab. */
  ensure(bridge?: BrowserBridge | null): void {
    const rawHostId = bridge?.activeTabId?.();
    const hostId = typeof rawHostId === 'string' && rawHostId.trim() ? rawHostId : null;
    if (this.activeId && this.tabs.has(this.activeId)) {
      if (!hostId || hostId === this.activeId) return;
      const existing = this.tabs.get(hostId);
      if (existing) {
        this.activeId = hostId;
        this.access.write(existing);
        return;
      }
      const state = this.access.read();
      this.tabs.set(hostId, { id: hostId, url: state.currentUrl, title: state.last?.title ?? '', ...state });
      this.activeId = hostId;
      return;
    }
    const id = hostId ?? this.nextId();
    const state = this.access.read();
    this.tabs.set(id, { id, url: state.currentUrl, title: state.last?.title ?? '', ...state });
    this.activeId = id;
  }

  /** Drops a tab that the visible host closed, so the tab list cannot show a ghost. */
  remove(id: string): void {
    this.tabs.delete(id);
    if (this.activeId === id) this.activeId = null;
  }

  private nextId(): string {
    this.counter += 1;
    return `tab-${this.counter}`;
  }

  /** Updates the active tab's address and title after a load or snapshot. */
  touch(url: string, title: string): void {
    const tab = this.activeId ? this.tabs.get(this.activeId) : undefined;
    if (!tab) return;
    tab.url = url;
    if (title) tab.title = title;
  }

  private save(): void {
    if (!this.activeId) return;
    const tab = this.tabs.get(this.activeId);
    if (!tab) return;
    const state = this.access.read();
    Object.assign(tab, state);
  }

  async openTab(url: string, bridge: BrowserBridge | null, wait: () => Promise<void>): Promise<void> {
    if (!bridge?.createTab) throw new Error(TAB_UNAVAILABLE);
    this.ensure(bridge);
    stalePending(this.access.read());
    this.save();
    const made = await bridge.createTab(url);
    const id = typeof made === 'string' && made.trim() ? made : this.nextId();
    const record: TabRecord = { id, url, title: '', ...emptyState(this.access) };
    this.tabs.set(id, record);
    this.activeId = id;
    this.access.write(record);
    await wait();
    this.touch(url, '');
  }

  async switchTab(id: string, bridge: BrowserBridge | null): Promise<void> {
    const tab = this.tabs.get(id);
    if (!tab) throw new Error(`There is no tab with id "${id}".`);
    if (id === this.activeId) return;
    if (!bridge?.switchTab) throw new Error(SWITCH_UNAVAILABLE);
    stalePending(this.access.read());
    this.save();
    this.activeId = id;
    this.access.write(tab);
    await bridge.switchTab(id);
  }

  async closeTab(id: string, bridge: BrowserBridge | null): Promise<void> {
    const tab = this.tabs.get(id);
    if (!tab) throw new Error(`There is no tab with id "${id}".`);
    if (!bridge?.closeTab) throw new Error(CLOSE_UNAVAILABLE);
    await bridge.closeTab(id);
    const wasActive = id === this.activeId;
    if (wasActive) stalePending(this.access.read());
    this.tabs.delete(id);
    if (!wasActive) return;
    const next = [...this.tabs.values()][0];
    if (!next) {
      this.activeId = null;
      this.access.write(emptyState(this.access));
      return;
    }
    this.activeId = next.id;
    this.access.write(next);
    if (bridge.switchTab) await bridge.switchTab(next.id);
  }

  list(): BrowserTabInfo[] {
    return [...this.tabs.values()].map((tab) => ({ id: tab.id, url: tab.url, title: tab.title, active: tab.id === this.activeId }));
  }

  clear(): void {
    this.tabs.clear();
    this.activeId = null;
    this.counter = 0;
  }
}
