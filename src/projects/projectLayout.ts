import { layoutClassFor, type LayoutClass } from '../hooks/useLayoutClass';

/** Smallest list pane that still reads well on a phone or a desktop split pane. */
export const PROJECT_LIST_MIN_WIDTH = 420;
/** Smallest preview pane that fits a project title, meta line and its chats. */
export const PROJECT_PREVIEW_MIN_WIDTH = 320;
/** Gap between the list and the preview. */
export const PROJECT_PANE_GAP = 16;
/** Room needed for the list and a preview beside it (two outer gaps included, as the screen always had). */
export const PROJECT_SPLIT_MIN_WIDTH = PROJECT_LIST_MIN_WIDTH + PROJECT_PREVIEW_MIN_WIDTH + 2 * PROJECT_PANE_GAP;

export interface ProjectPaneLayout {
  /** True when the preview opens beside the list. */
  split: boolean;
  listWidth: number;
  /** 0 when the preview is not shown beside the list. */
  previewWidth: number;
  layoutClass: LayoutClass;
}

/**
 * Layout for the room the Projects screen really has, which can be narrower than the window in a desktop split pane.
 * Narrow phones and half-open foldables get the list alone; wide foldables, tablets in landscape and desktop windows
 * get the list beside the preview. Pure, so every width is tested without a screen.
 */
export function projectPaneLayout(roomWidth: number, windowWidth = roomWidth): ProjectPaneLayout {
  const width = Math.max(0, Math.round(Number.isFinite(roomWidth) ? roomWidth : 0));
  const windowPane = Math.max(0, Math.round(Number.isFinite(windowWidth) ? windowWidth : 0));
  const layoutClass = layoutClassFor(windowPane);
  if (width < PROJECT_SPLIT_MIN_WIDTH) return { split: false, listWidth: width, previewWidth: 0, layoutClass };
  const half = Math.round((width - PROJECT_PANE_GAP) / 2);
  const listWidth = Math.min(520, Math.max(PROJECT_LIST_MIN_WIDTH, half));
  return { split: true, listWidth, previewWidth: width - listWidth - PROJECT_PANE_GAP, layoutClass };
}
