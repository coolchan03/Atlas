import { Alert, Linking } from 'react-native';
import { navigationRef } from '../utils/navigationRef';
import { useAppStore, useAuthStore, useChatStore } from '../stores';
import { navigateGuarded, openScreenGuarded } from './navigateGuarded';

/** Where an atlas://app/<where> link goes (the launcher shortcuts and the canvas widget use these). */
export type AppLinkTarget = 'chat' | 'call' | 'record' | 'brief' | 'news' | 'schedule' | 'feed' | 'widgets' | 'canvas' | 'assist' | 'lookup' | 'ask' | 'run'
  | 'skills' | 'models' | 'backup' | 'backup-servers' | 'connections' | 'settings' | 'tools' | 'workflows' | 'statistics' | 'hypothesis' | 'roundtable' | 'visual-novel' | 'learn' | 'music';
/**
 * 'assist' comes from AssistActivity when Atlas is the phone's assistant; it opens a new chat like 'chat'.
 * 'lookup' (atlas://app/lookup?text=...) opens Look up, with the shared screen text ready to search or copy.
 * 'ask' (atlas://app/ask?q=...) opens a new chat with the question typed in, not sent.
 * 'run' (atlas://app/run?task=...) offers to run a saved scheduled task now. It always asks first, because any app or web page
 * can open an atlas:// link.
 */
const TARGETS: AppLinkTarget[] = ['chat', 'call', 'record', 'brief', 'news', 'schedule', 'feed', 'widgets', 'canvas', 'assist', 'lookup', 'ask', 'run',
  'skills', 'models', 'backup', 'backup-servers', 'connections', 'settings', 'tools', 'workflows', 'statistics', 'hypothesis', 'roundtable', 'visual-novel', 'learn', 'music'];

export interface AppLink { target: AppLinkTarget; text?: string }

const MAX_TEXT = 300;
/** Shared screen text can be a few lines, so Look up keeps more of it than a short question. */
const MAX_LOOKUP_TEXT = 1200;

function queryValue(query: string, key: string, max = MAX_TEXT): string | undefined {
  for (const part of query.split('&')) {
    const [k, ...rest] = part.split('=');
    if (k !== key) continue;
    try {
      const value = decodeURIComponent(rest.join('=').replace(/\+/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, max);
      return value || undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** The target and text of a link like "atlas://app/call" or "atlas://app/ask?q=hello", or null for any other link. */
export function parseAppLink(url: string | null | undefined): AppLink | null {
  const m = /^atlas:\/\/app\/([a-z-]+)\/?(?:\?([^#]*))?$/i.exec(url ?? '');
  const where = m?.[1].toLowerCase() as AppLinkTarget | undefined;
  if (!where || !TARGETS.includes(where)) return null;
  if (where === 'ask' || where === 'run') {
    const text = queryValue(m?.[2] ?? '', where === 'ask' ? 'q' : 'task');
    return text ? { target: where, text } : null;
  }
  if (where === 'lookup') {
    const text = queryValue(m?.[2] ?? '', 'text', MAX_LOOKUP_TEXT) ?? queryValue(m?.[2] ?? '', 'q', MAX_LOOKUP_TEXT);
    return text ? { target: where, text } : { target: where };
  }
  return { target: where };
}

/** The target in a link like "atlas://app/call", or null for any other link. */
export function appLinkTarget(url: string | null | undefined): AppLinkTarget | null {
  return parseAppLink(url)?.target ?? null;
}

let waiting: AppLink | null = null;

function openNewChat(starter?: string): void {
  const s = useAppStore.getState();
  const modelId = s.activeModelId || s.downloadedModels[0]?.id;
  if (!modelId) { void openScreenGuarded('Main', { screen: 'ModelsTab' }); return; }
  const conversationId = useChatStore.getState().createConversation(modelId);
  void navigateGuarded('Chat', starter ? { conversationId, starter } : { conversationId });
}

/** Opens the Schedule page and offers to run the saved task with that name (any case). */
function offerTaskRun(name: string): void {
  void navigateGuarded('Schedule').then((opened) => {
    if (!opened) return;
    const { useSchedule } = require('../schedule/store');
    const tasks = useSchedule.getState().tasks as Array<{ id: string; name: string }>;
    const task = tasks.find((t) => t.name.trim().toLowerCase() === name.toLowerCase());
    if (!task) { Alert.alert('No such task', `There is no saved task named "${name}".`); return; }
    Alert.alert('Run this task now?', task.name, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Run', onPress: () => {
        const { runTask } = require('../schedule/runner');
        (runTask(task.id) as Promise<string | null>)
          .then((error) => { if (error) Alert.alert('Could not run it', error); })
          .catch((e: unknown) => Alert.alert('Could not run it', String(e)));
      } },
    ]);
  });
}

/** Plays the newest news briefing out loud, or opens the briefing page when there is none yet. */
function playLatestNews(): void {
  const { briefings, BRIEF_PROJECT } = require('../atlasTools/dailyBrief');
  const list = (briefings() as Array<{ createdAt: number; podcast?: unknown[] }>).filter((r) => r.podcast?.length);
  const latest = list.reduce<{ createdAt: number } | null>((best, r) => (!best || r.createdAt > best.createdAt ? r : best), null);
  if (!latest) { void navigateGuarded('DailyBrief'); return; }
  void navigateGuarded('Study', { projectId: BRIEF_PROJECT, openAt: latest.createdAt, autoPlay: true });
}

const SCREENS: Partial<Record<AppLinkTarget, string>> = {
  record: 'Recorder', brief: 'DailyBrief', schedule: 'Schedule', feed: 'OfflineFeed', widgets: 'WidgetStudio', canvas: 'CanvasWidget',
  skills: 'Skills', models: 'ModelHub', backup: 'Backup', connections: 'ConnectionsAutomation', tools: 'Tools',
  workflows: 'Workflows', statistics: 'Statistics', hypothesis: 'HypothesisLab', roundtable: 'Roundtable',
  'visual-novel': 'VisualNovel', learn: 'LearningMemory', music: 'MusicStudio',
};

function targetDestination(target: AppLinkTarget): { screen: string; params?: Record<string, unknown> } | null {
  if (target === 'settings') return { screen: 'Main', params: { screen: 'SettingsTab' } };
  if (target === 'backup-servers') return { screen: 'ModelHub', params: { tab: 'backup' } };
  const screen = SCREENS[target];
  return screen ? { screen } : null;
}

/** Destination for old and alias app links, so restored shortcuts keep working with the current hub layout. */
export function legacyAppLinkDestination(url: string | null | undefined): { screen: string; params?: Record<string, unknown> } | null {
  const link = parseAppLink(url);
  return link ? targetDestination(link.target) : null;
}

/** Opens the screen a shortcut asked for, once the navigation is ready and the app is not locked behind a PIN. */
export function flushAppLink(): void {
  if (!waiting || !navigationRef.isReady()) return;
  const auth = useAuthStore.getState();
  if (auth.isEnabled && auth.isLocked) return;
  const { target, text } = waiting;
  waiting = null;
  const destination = targetDestination(target);
  if (target === 'settings' && destination) void openScreenGuarded(destination.screen, destination.params);
  else if (destination) void (destination.params ? navigateGuarded(destination.screen, destination.params) : navigateGuarded(destination.screen));
  else if (target === 'call') void navigateGuarded('Call', {});
  else if (target === 'news') playLatestNews();
  else if (target === 'run' && text) offerTaskRun(text);
  else if (target === 'lookup') void navigateGuarded('LookUp', text ? { text } : undefined);
  else openNewChat(target === 'ask' ? text : undefined);
}

/** Finishes an MCP browser sign-in that the browser sent back to atlas://mcp/oauth. */
async function finishMcpOAuth(url: string): Promise<void> {
  try {
    const { useMcpStore } = require('../stores/mcpStore');
    const name = await useMcpStore.getState().completeOAuth(url);
    Alert.alert('Signed in', `${name} is ready to use.`);
  } catch (e) {
    Alert.alert('Could not sign in', String((e as Error)?.message || e));
  }
}

export function openAppLink(url: string | null | undefined): void {
  if (/^atlas:\/\/mcp\/oauth\/?(?:\?|$)/i.test(url ?? '')) { void finishMcpOAuth(url as string); return; }
  const link = parseAppLink(url);
  if (!link) return;
  waiting = link;
  flushAppLink();
}

/** Listens for shortcut links, from the launch and while the app runs. Returns the way to stop. */
export function startAppLinks(): () => void {
  Linking.getInitialURL().then(openAppLink).catch(() => undefined);
  const subscription = Linking.addEventListener('url', (e) => openAppLink(e.url));
  const unlocked = useAuthStore.subscribe(flushAppLink);
  return () => { subscription.remove(); unlocked(); };
}
