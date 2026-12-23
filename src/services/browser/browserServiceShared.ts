import type { PageElement } from './pageSnapshot';
import type { Decision } from '../confirmChoice';
import type { BrowserScreenshot, VisualPoint } from './browserVisual';

/** The device boundary: the WebView the browser screen provides. Optional methods enable real tabs and visual fallback. */
export interface BrowserBridge {
  load(url: string): void;
  run(script: string): void;
  /** Creates a new tab for the URL and returns its id (or void when the host assigns one). */
  createTab?(url: string): string | void | Promise<string | void>;
  /** Shows an existing tab. */
  switchTab?(tabId: string): void | Promise<void>;
  /** Closes a tab and releases its view. */
  closeTab?(tabId: string): void | Promise<void>;
  /** Returns the id of the tab the host shows now, so initial and recreated tabs keep one shared id. */
  activeTabId?(): string | null;
  /** Captures the visible page for screenshot-backed visual fallback. */
  captureScreenshot?(): BrowserScreenshot | Promise<BrowserScreenshot>;
  /** Finds a control by its visible words in the screenshot and returns page coordinates. */
  locateVisual?(query: string, screenshot: BrowserScreenshot): VisualPoint | null | Promise<VisualPoint | null>;
  /** Taps page coordinates found by the visual fallback. */
  tapAt?(x: number, y: number): void | Promise<void>;
}

export type { Decision } from '../confirmChoice';
export type Confirm = (title: string, message: string, options: { allowSite: boolean }) => Promise<Decision>;

/** How long an element is outlined before Atlas presses or types into it, so the person can see it. */
export const HIGHLIGHT_MS = 400;
export const pause = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const BROWSER_TIMEOUTS = { load: 30_000, reply: 10_000 };
export const NOT_OPEN = 'The browser is not open. Use browse_open with a web address to open it.';
export const PRIVATE_STOP = 'The browser stopped: the page tried to go to a private or local network address.';

export interface LoadWaiter { resolve: () => void; reject: (e: Error) => void }

export interface PressReview {
  id: number;
  el: PageElement;
  action: 'click' | 'submit';
  risk: string | null;
  sensitive: boolean;
  neverAuto: boolean;
}

export interface AllowedPress {
  el: PageElement;
  risk: string;
  sensitive: boolean;
  neverAuto: boolean;
}

/** How the person and the model name an element: its label when it has one, else its number. */
export const nameOf = (el: PageElement, id: number): string => (el.label ? `"${el.label}"` : `[${id}]`);
