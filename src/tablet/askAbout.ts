/**
 * Ask about what you are looking at (addendum part 11). A document, table or code screen reports its current selection;
 * the side panel then offers "Ask about the selection", which opens the assistant beside the work with that selection
 * typed in the message box. Nothing goes to a model until the person presses Send, and only the selection goes, never the
 * whole file or other project data. Everything the screens do on their own (running code, editing cells) needs no model.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { changeBeside, useWorkspace } from './workspaceStore';
import { useWorkspaceHostId } from './AdaptivePanes';
import { useInBesidePane } from './besideContext';

export interface AskSelection {
  /** What kind of thing is selected, in plain words: 'code', 'rows', 'text'. */
  kind: 'code' | 'rows' | 'text';
  /** Short name shown on the button, such as 'the selected code' or '12 rows of orders'. */
  label: string;
  text: string;
}

/** The most that goes into the message box. Longer selections are cut, and the message says so. */
export const ASK_LIMIT = 4000;

interface SelectionState {
  byHost: Record<string, AskSelection>;
  report: (host: string, sel: AskSelection | null) => void;
}

export const useAskSelections = create<SelectionState>((set, get) => ({
  byHost: {},
  report: (host, sel) => {
    const cur = get().byHost[host];
    if (!sel || !sel.text.trim()) {
      if (cur) { const { [host]: _gone, ...rest } = get().byHost; set({ byHost: rest }); }
      return;
    }
    if (cur && cur.text === sel.text && cur.label === sel.label) return;
    set({ byHost: { ...get().byHost, [host]: sel } });
  },
}));

/** The message the assistant opens with: the selection, fenced, and room for the person's question. */
export function askDraft(sel: AskSelection): string {
  const cut = sel.text.length > ASK_LIMIT;
  const body = cut ? sel.text.slice(0, ASK_LIMIT) : sel.text;
  const fence = sel.kind === 'code' ? '```' : '"""';
  const note = cut ? `\n(Only the first ${ASK_LIMIT} characters of the selection are included.)` : '';
  return `About ${sel.label}:\n${fence}\n${body}\n${fence}${note}\n\n`;
}

/**
 * Asks about the host's selection. When a chat is already open (this tool was opened from it, or it sits in the chat
 * list's pane), that chat is reused: the selection goes into its message box as a quote and the person is taken back to
 * it. A second chat screen beside would switch the open chat and stop its queued messages. Only when no chat is open does
 * the assistant open beside the work, as a new chat with the selection typed in. Nothing is sent until Send.
 */
export function askAboutSelection(host: string): 'existing' | 'beside' | 'none' {
  const sel = useAskSelections.getState().byHost[host];
  if (!sel) return 'none';
  const ws = useWorkspace.getState();
  const text = askDraft(sel);
  if (ws.chatMounts.route + ws.chatMounts.pane > 0 || ws.besides[host]?.screen === 'Chat') {
    const { useChatStore } = require('../stores');
    const { useQuoteDraft } = require('../utils/quoteDraft');
    const active: string | null = useChatStore.getState().activeConversationId ?? null;
    useQuoteDraft.getState().set(text, active);
    if (ws.besides[host]?.screen !== 'Chat') {
      const { navigationRef } = require('../utils/navigationRef');
      try {
        if (ws.chatMounts.route > 0) navigationRef.navigate('Chat', active ? { conversationId: active } : undefined);
        else navigationRef.navigate('Main', { screen: 'ChatsTab' });
      } catch { /* navigation not ready: the quote waits in the chat's box */ }
    }
    return 'existing';
  }
  // A chat left beside another screen further back closes first (its typed text is kept as that chat's draft), so only
  // one chat screen is ever mounted.
  for (const [other, content] of Object.entries(ws.besides)) if (other !== host && content.screen === 'Chat') ws.setBeside(other, null);
  changeBeside(host, { screen: 'Chat', params: { starter: text }, title: 'Assistant' });
  return 'beside';
}

/**
 * For screens: report what is selected now (null for nothing). Does nothing on a phone, outside a pane host, or when
 * the screen is itself the one shown beside (so the assistant never asks about its own panel).
 */
export function useReportSelection(sel: AskSelection | null): void {
  const hostId = useWorkspaceHostId();
  const inside = useInBesidePane();
  const canShowBeside = useWorkspace((s) => (hostId ? s.hosts.includes(hostId) : false));
  const host = inside || !canShowBeside ? null : hostId;
  const text = sel?.text ?? '';
  const label = sel?.label ?? '';
  const kind = sel?.kind ?? 'text';
  useEffect(() => {
    if (!host) return undefined;
    useAskSelections.getState().report(host, text ? { kind, label, text } : null);
    return undefined;
  }, [host, kind, label, text]);
  useEffect(() => () => { if (host) useAskSelections.getState().report(host, null); }, [host]);
}

/** The code screen's selection: the highlighted part, or the whole snippet when nothing is highlighted, with its last output. */
export function codeSelection(code: string, range: { start: number; end: number } | null, output?: string | null): AskSelection | null {
  const picked = range && range.end > range.start ? code.slice(range.start, range.end) : code;
  if (!picked.trim()) return null;
  const commented = output ? output.split('\n').map((l) => `// ${l}`).join('\n') : '';
  const withOutput = output ? `${picked}\n\n// Output:\n${commented}` : picked;
  return { kind: 'code', label: range && range.end > range.start ? 'the selected code' : 'this code', text: withOutput };
}

/** Rows shown in a table: the column names and at most `max` rows, never the rest of the database. */
export const ROWS_LIMIT = 50;
export function rowsSelection(columns: string[], rows: (string | number | null)[][], what: string): AskSelection | null {
  const max = ROWS_LIMIT;
  if (!columns.length || !rows.length) return null;
  const shown = rows.slice(0, max);
  const lines = [columns.join(' | '), ...shown.map((r) => r.map((v) => (v === null ? '' : String(v))).join(' | '))];
  const more = rows.length > max ? `\n(${rows.length - max} more rows not included.)` : '';
  return { kind: 'rows', label: `${shown.length} ${shown.length === 1 ? 'row' : 'rows'} of ${what}`, text: lines.join('\n') + more };
}

/** The table screen's rows: what is on screen, named by its table or as a query result. */
export function dbSelection(result: { columns: string[]; rows: (string | number | null)[][] } | null, source: { table: string } | { sql: string } | null): AskSelection | null {
  if (!result) return null;
  return rowsSelection(result.columns, result.rows, source && 'table' in source ? source.table : 'the query result');
}
