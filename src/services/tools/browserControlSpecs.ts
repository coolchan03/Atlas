import type { ToolDefinition } from './types';

/** Browser controls added for fuller website use (Scrolling, history, keys) on Android and Windows. */
export const BROWSER_CONTROL_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'browse_click_text', name: 'browse_click_text', displayName: 'Press a button or link by its words', icon: 'mouse-pointer',
    description: 'Find a visible button, link, tab, choice or menu item by its words and press it, without reading the page first. If more than one control matches, nothing is pressed and the matches are listed so you can call browse_click with the right number. Pressing something that sends, buys, pays, deletes or submits a form is shown to the person first, and only happens if they say yes.', needsWebView: true,
    parameters: {
      text: { type: 'string', description: 'The words on the button or link, for example "Sign in"', required: true },
      kind: { type: 'string', description: 'Optional kind of control, to narrow the match', enum: ['link', 'button', 'menuitem', 'tab', 'choice'] },
    },
  },
  {
    id: 'browse_fill', name: 'browse_fill', displayName: 'Fill a field by its label', icon: 'edit-3',
    description: 'Type text into the one visible text field whose label matches, without reading the page first. If more than one field matches, nothing is typed and the matches are listed so you can call browse_type with the right number. submit="true" also sends the form, and the person is asked first. Never type a password or a payment field: the person types those into the browser window themselves.', needsWebView: true,
    parameters: {
      label: { type: 'string', description: 'The label of the field, for example "Email" or "Full name"', required: true },
      text: { type: 'string', description: 'The text to type', required: true },
      submit: { type: 'string', description: 'true to send the form after typing (the person is asked first)', enum: ['true', 'false'] },
    },
  },
  {
    id: 'browse_wait', name: 'browse_wait', displayName: 'Wait for the page to update', icon: 'clock',
    description: 'Wait for the open page to change before reading it again: for some words to appear, for the web address to contain part of a link, or both. Waits up to 8 seconds per call; call it again to keep waiting. Use it after opening a page that loads its content late, or after pressing something that opens a panel. Then call browse_read to see the page.', needsWebView: true,
    parameters: {
      text: { type: 'string', description: 'Words to wait for in the page text or title' },
      url_contains: { type: 'string', description: 'Part of the web address to wait for, for example /dashboard' },
      timeout_ms: { type: 'number', description: 'How long to wait, 300 to 8000 milliseconds (default 5000)' },
    },
  },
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
