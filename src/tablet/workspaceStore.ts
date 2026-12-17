/**
 * What the tablet panes show, kept outside the screens so a pane hidden by a smaller window (folding, rotating, resizing)
 * gets its selection back when the window grows again (docs/design/ATLANTIS_DESIGN_SYSTEM.md, "Keeping state").
 *
 * - chat: the chat open beside the chat list.
 * - beside: a preview, artifact or document opened next to the chat (spec part 11, tablet side-by-side viewing).
 *
 * openBeside() is what a widget or artifact calls instead of navigating: when a pane host on screen can show it next to
 * the chat it goes there, otherwise it opens full screen exactly as before (phones, narrow windows).
 */
import { create } from 'zustand';
import { navigationRef } from '../utils/navigationRef';

export interface PaneRoute { conversationId?: string; privateChat?: boolean }

/** Screens that can open beside a chat. Each is the existing full-screen screen, given the route it would have had. */
export type BesideScreen = 'CodePreview' | 'Artifacts' | 'DocumentPreview' | 'ProjectDocuments';
export interface BesideContent { screen: BesideScreen; params?: object; title: string }

interface WorkspaceState {
  chat: PaneRoute | null;
  beside: BesideContent | null;
  /** Pane hosts on screen that can show something beside the chat right now. */
  besideHosts: number;
  setChat: (chat: PaneRoute | null) => void;
  showBeside: (content: BesideContent | null) => void;
  registerBesideHost: () => () => void;
}

export const useWorkspace = create<WorkspaceState>((set, get) => ({
  chat: null,
  beside: null,
  besideHosts: 0,
  setChat: (chat) => set({ chat }),
  showBeside: (beside) => set({ beside }),
  registerBesideHost: () => {
    set({ besideHosts: get().besideHosts + 1 });
    let done = false;
    return () => {
      if (done) return;
      done = true;
      set({ besideHosts: Math.max(0, get().besideHosts - 1) });
    };
  },
}));

const TITLES: Record<BesideScreen, string> = { CodePreview: 'Preview', Artifacts: 'Artifact', DocumentPreview: 'Document', ProjectDocuments: 'Project documents' };

/** True when opening something now would show it beside the chat instead of full screen. */
export const canOpenBeside = (): boolean => useWorkspace.getState().besideHosts > 0;

/** Opens a screen beside the chat on a wide or unfolded screen, or full screen otherwise. Returns where it went. */
export function openBeside(screen: BesideScreen, params?: object, title?: string): 'beside' | 'fullScreen' | 'none' {
  if (canOpenBeside()) {
    useWorkspace.getState().showBeside({ screen, params, title: title ?? TITLES[screen] });
    return 'beside';
  }
  if (screen === 'ProjectDocuments') return 'none'; // the documents reader has no full-screen route
  try { (navigationRef as any).navigate(screen, params); return 'fullScreen'; } catch { return 'none'; }
}

export const closeBeside = (): void => useWorkspace.getState().showBeside(null);

/** For tests. */
export const resetWorkspace = (): void => useWorkspace.setState({ chat: null, beside: null, besideHosts: 0 });
