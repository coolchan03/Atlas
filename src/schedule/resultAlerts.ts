/**
 * Proactive notices: when a scheduled task Atlas ran by itself finds something (a watched page changed, a new video, a briefing
 * is ready, an overnight result), the phone shows what it found, not only that a task was due. Tapping opens Atlas. Off during
 * quiet hours (the result waits in its chat), and can be switched off on Scheduled tasks.
 */
import { NativeModules, Platform } from 'react-native';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { quietNow } from './quietHours';
import logger from '../utils/logger';

export const PREVIEW_CHARS = 180;

interface ResultAlertState { enabled: boolean; setEnabled: (on: boolean) => void }

export const useResultAlerts = create<ResultAlertState>()(persist((set) => ({
  enabled: true,
  setEnabled: (enabled) => set({ enabled }),
}), { name: 'atlas-result-alerts', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ enabled: s.enabled }) }));

/** The notice for one result: the task's name, and the first lines of what it found with markdown marks taken out. Pure. */
export function resultNotice(taskName: string, answer: string): { title: string; body: string } {
  const plain = answer
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const body = plain.length > PREVIEW_CHARS ? `${plain.slice(0, PREVIEW_CHARS - 3).trimEnd()}...` : plain;
  return { title: `Atlantis: ${taskName}`.slice(0, 80), body: body || 'A result is ready. Tap to open Atlantis.' };
}

/** Shows a notice when the setting is on, the phone can show one and quiet hours are not on. True when it was shown. */
export async function postNotice(notice: { id: string; title: string; body: string }, now = Date.now()): Promise<boolean> {
  if (!useResultAlerts.getState().enabled || quietNow(now)) return false;
  // The Windows app shows its own system notice for results found by a scheduled task.
  const desktop = (globalThis as { atlasHost?: { notify?: (title: string, body: string) => Promise<void> | void } }).atlasHost;
  if (typeof desktop?.notify === 'function') {
    try { await desktop.notify(notice.title, notice.body); return true; } catch (error) {
      logger.warn('[ResultAlerts] could not show the desktop notice:', error instanceof Error ? error.message : String(error));
      return false;
    }
  }
  if (Platform.OS !== 'android') return false;
  const module = NativeModules.AtlasTaskAlarms as { postAlert?: (id: string, title: string, body: string) => Promise<boolean> } | undefined;
  if (!module?.postAlert) return false;
  try { return !!(await module.postAlert(notice.id, notice.title, notice.body)); } catch (error) {
    logger.warn('[ResultAlerts] could not show the notice:', error instanceof Error ? error.message : String(error));
    return false;
  }
}

/** Shows what a task found (see postNotice for when it is shown). */
export function notifyResult(taskName: string, answer: string, now = Date.now()): Promise<boolean> {
  return postNotice({ id: `result-${now}`, ...resultNotice(taskName, answer) }, now);
}

/** The answer kept in a result chat: its last message from Atlas. */
export function lastAnswerOf(chatId: string): string {
  const { useChatStore } = require('../stores') as { useChatStore: { getState: () => { conversations: { id: string; messages: { role: string; content: string }[] }[] } } };
  const chat = useChatStore.getState().conversations.find((c) => c.id === chatId);
  return [...(chat?.messages ?? [])].reverse().find((m) => m.role === 'assistant')?.content ?? '';
}
