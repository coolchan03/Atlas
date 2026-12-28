/** Windows Quick Ask rules: optional global shortcut, compact resizable window, paste, drag, Esc and open in workspace. */
export interface QuickAskSettings { enabled: boolean; shortcut: string; width: number; height: number; alwaysOnTop?: boolean }
export interface QuickAskInput { text: string; files: Array<{ name: string; size: number; uri: string }>; imageUri?: string }

export const DEFAULT_QUICK_ASK: QuickAskSettings = { enabled: false, shortcut: 'CommandOrControl+Shift+Space', width: 420, height: 220 };
export const QUICK_ASK_MIN = { width: 320, height: 160 };
export const QUICK_ASK_MAX = { width: 900, height: 720 };

export function normalizeQuickAskSettings(input: Partial<QuickAskSettings>): QuickAskSettings {
  const width = Math.round(Math.max(QUICK_ASK_MIN.width, Math.min(QUICK_ASK_MAX.width, Number(input.width) || DEFAULT_QUICK_ASK.width)));
  const height = Math.round(Math.max(QUICK_ASK_MIN.height, Math.min(QUICK_ASK_MAX.height, Number(input.height) || DEFAULT_QUICK_ASK.height)));
  const shortcut = (input.shortcut ?? DEFAULT_QUICK_ASK.shortcut).trim() || DEFAULT_QUICK_ASK.shortcut;
  return { enabled: input.enabled === true, shortcut, width, height, ...(input.alwaysOnTop !== undefined ? { alwaysOnTop: input.alwaysOnTop !== false } : {}) };
}

export function quickAskSubmission(input: QuickAskInput): { text: string; files: number; hasImage: boolean; valid: boolean } {
  const text = input.text.trim();
  return { text, files: input.files.length, hasImage: !!input.imageUri, valid: !!(text || input.files.length || input.imageUri) };
}

export function quickAskOnEscape(): { action: 'dismiss'; keepDraft: true } {
  return { action: 'dismiss', keepDraft: true };
}

export function quickAskOpenInWorkspace(resultText: string, conversationId?: string): { route: 'Chat'; text: string; conversationId?: string } {
  return { route: 'Chat', text: resultText.trim(), ...(conversationId ? { conversationId } : {}) };
}
