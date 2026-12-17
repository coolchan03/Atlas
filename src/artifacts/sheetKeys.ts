/**
 * Keyboard handling for the spreadsheet grid, as on a desktop spreadsheet. While a cell is selected: arrows move (Shift+arrow
 * grows the selection), Tab and Shift+Tab move right and left, Enter or F2 edits the cell, typing a character starts editing
 * with that character, Delete or Backspace clears the selection, Escape collapses it to one cell. While editing: Enter keeps
 * the text and moves down, Tab keeps it and moves right, Escape puts the old text back. Pure, so it is tested without a keyboard.
 */
export interface GridKey { key: string; shift?: boolean; ctrl?: boolean; alt?: boolean; meta?: boolean }

export type GridAction =
  | { type: 'move'; dRow: number; dCol: number; extend: boolean }
  | { type: 'edit'; text?: string }
  | { type: 'clear' }
  | { type: 'collapse' }
  | { type: 'commit'; dRow: number; dCol: number }
  | { type: 'cancel' };

const ARROWS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

function whileEditing(k: GridKey, command: boolean): GridAction | null {
  if (k.key === 'Escape') return { type: 'cancel' };
  if (command) return null;
  if (k.key === 'Tab') return { type: 'commit', dRow: 0, dCol: k.shift ? -1 : 1 };
  if (k.key === 'Enter') return { type: 'commit', dRow: k.shift ? -1 : 1, dCol: 0 };
  return null;
}

const SELECTED: Record<string, (k: GridKey) => GridAction> = {
  Tab: (k) => ({ type: 'move', dRow: 0, dCol: k.shift ? -1 : 1, extend: false }),
  Enter: () => ({ type: 'edit' }),
  F2: () => ({ type: 'edit' }),
  Delete: () => ({ type: 'clear' }),
  Backspace: () => ({ type: 'clear' }),
  Escape: () => ({ type: 'collapse' }),
};

/** What a key does in the grid, or null when the grid leaves it alone (shortcuts such as Ctrl+S, keys inside the cell editor). */
export function gridKeyAction(k: GridKey, editing: boolean): GridAction | null {
  const command = !!(k.ctrl || k.meta || k.alt);
  if (editing) return whileEditing(k, command);
  if (command) return null;
  const arrow = ARROWS[k.key];
  if (arrow) return { type: 'move', dRow: arrow[0], dCol: arrow[1], extend: !!k.shift };
  const known = SELECTED[k.key];
  if (known) return known(k);
  return k.key.length === 1 ? { type: 'edit', text: k.key } : null;
}

/** Moves a position by a step, kept inside the grid. */
export function step(p: { row: number; col: number }, d: { dRow: number; dCol: number }, size: { rows: number; cols: number }): { row: number; col: number } {
  return { row: Math.min(Math.max(p.row + d.dRow, 0), size.rows - 1), col: Math.min(Math.max(p.col + d.dCol, 0), size.cols - 1) };
}
