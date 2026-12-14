/**
 * The Windows app's chat-first layout: on a wide window the app opens on a chat, the chat list is the one navigation,
 * and the rest of Atlas shows quietly around it: a folded Tools list and a row of places in the chat list, a short
 * activity line under them, and a few things to try on an empty chat. These are the lists and the pure rules.
 */
import { NAV_ITEMS } from '../utils/navBar';
import type { NavItemId } from '../utils/navBar';

export interface DesktopTool { id: string; label: string; icon: string; screen: string; params?: object }

/** Features that work in the Windows app, as quiet links in the chat list's Tools section. */
export const DESKTOP_TOOLS: DesktopTool[] = [
  { id: 'jobs', label: 'Job applications', icon: 'briefcase', screen: 'Jobs' },
  { id: 'practice', label: 'My practice', icon: 'clipboard', screen: 'MyPractice' },
  { id: 'quick', label: 'Quick answer', icon: 'zap', screen: 'QuickAnswer' },
  { id: 'folders', label: 'Folder helper', icon: 'folder', screen: 'FolderHelper' },
  { id: 'schedule', label: 'Overnight and scheduled', icon: 'moon', screen: 'Schedule' },
  { id: 'watchers', label: 'Watchers', icon: 'eye', screen: 'Watchers' },
  { id: 'brief', label: 'Daily brief', icon: 'sun', screen: 'DailyBrief' },
  { id: 'ontology', label: 'People and places', icon: 'share-2', screen: 'Ontology' },
  { id: 'knowledge', label: 'Knowledge base', icon: 'book', screen: 'KnowledgeBase' },
  { id: 'github', label: 'GitHub', icon: 'github', screen: 'GitHub' },
  { id: 'database', label: 'Database browser', icon: 'database', screen: 'Database' },
  { id: 'roundtable', label: 'Roundtable', icon: 'users', screen: 'Roundtable' },
  { id: 'literature', label: 'Literature reviews', icon: 'book-open', screen: 'LiteratureReview' },
  { id: 'games', label: 'Game sheets and dice', icon: 'box', screen: 'GameSheets' },
  { id: 'howto', label: 'How-to', icon: 'help-circle', screen: 'HowTo' },
];

/** The places of the app other than chats, as a small row at the foot of the chat list, in the person's own order. */
export function desktopPlaces(order: NavItemId[], visible: NavItemId[]) {
  return order
    .filter((id) => id !== 'chats' && visible.includes(id))
    .map((id) => NAV_ITEMS.find((i) => i.id === id))
    .filter((i): i is (typeof NAV_ITEMS)[number] => !!i);
}

/** Things to try on an empty chat: each one shows a different part of Atlas, written as a message to send. */
export const TRY_ASKS: Array<{ label: string; ask: string }> = [
  { label: 'Watch a company', ask: 'Watch Nvidia\'s SEC filings and tell me when a new one is filed.' },
  { label: 'Search privately', ask: 'Search the web for the best offline map apps and compare the top three.' },
  { label: 'Code while I sleep', ask: 'Tonight, add a dark mode toggle to my project and run the tests.' },
  { label: 'Write a book', ask: 'Write a short book from the chats and files in my project.' },
  { label: 'Who came up', ask: 'Which people and projects have come up in my chats this month?' },
  { label: 'Save a link', ask: 'Save this link to my project\'s knowledge: ' },
  { label: 'Build a small app', ask: 'Build me a small app that tracks the books I read.' },
  { label: 'Open in VS Code', ask: 'Open my current project in VS Code.' },
];

/** Four asks for the day, a different set each day so the empty chat does not always say the same thing. */
export function asksForDay(day: number, count = 4) {
  const start = ((day % TRY_ASKS.length) + TRY_ASKS.length) % TRY_ASKS.length;
  return Array.from({ length: Math.min(count, TRY_ASKS.length) }, (_v, i) => TRY_ASKS[(start + i) % TRY_ASKS.length]);
}

/** The short activity line under the Tools: only what is running, so it stays empty when nothing is. */
export function activityLine(watchers: number, scheduled: number): string {
  const parts: string[] = [];
  if (scheduled > 0) parts.push(scheduled === 1 ? '1 scheduled task' : `${scheduled} scheduled tasks`);
  if (watchers > 0) parts.push(watchers === 1 ? '1 watcher' : `${watchers} watchers`);
  return parts.join(', ');
}
