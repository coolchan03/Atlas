import type { ToolDefinition } from './types';

/** Browser controls added for fuller website use (Scrolling, history, keys) on Android and Windows. */
export const BROWSER_CONTROL_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'browse_scroll', name: 'browse_scroll', displayName: 'Scroll the browser page', icon: 'arrow-down',
    description: 'Scroll the open browser page up or down. Use it to reach a link, field or text that is further down the page, then call browse_read to see the new view.',
    needsWebView: true,
    parameters: {
      direction: { type: 'string', description: 'up or down', enum: ['up', 'down'], required: true },
      amount: { type: 'number', description: 'How many pixels to scroll (100 to 3000, default 700)' },
    },
  },
  {
    id: 'browse_back', name: 'browse_back', displayName: 'Go back in the browser', icon: 'arrow-left',
    description: 'Go back one page in the browser history. Call browse_read to see the page now.',
    needsWebView: true,
    parameters: {},
  },
  {
    id: 'browse_resume', name: 'browse_resume', displayName: 'Continue after the person acted', icon: 'play',
    description: 'Continue after the person finished a step Atlantis cannot do: typing a password, entering a verification code, solving a CAPTCHA, choosing an upload file or completing a payment. Ask the person to do it in the browser window, then call this and read the page again.',
    needsWebView: true,
    parameters: {},
  },
  {
    id: 'browse_tabs', name: 'browse_tabs', displayName: 'List, switch or close browser tabs', icon: 'layers',
    description: 'List the open browser tabs with their ids, switch to another tab, or close a tab. Use browse_open with newTab=true to open another page in a new tab.',
    needsWebView: true,
    parameters: {
      action: { type: 'string', description: 'list, switch or close (default list)', enum: ['list', 'switch', 'close'] },
      id: { type: 'string', description: 'The tab id from browse_tabs list, needed for switch and close' },
    },
  },
  {
    id: 'browse_key', name: 'browse_key', displayName: 'Press a key in the browser', icon: 'command',
    description: 'Press a key on the focused field in the browser page, such as Enter, Tab, Escape, arrow keys or Backspace. The person is asked first.',
    needsWebView: true,
    parameters: { key: { type: 'string', description: 'Enter, Tab, Escape, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Backspace or Space', enum: ['Enter', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace', 'Space'], required: true } },
  },
];
