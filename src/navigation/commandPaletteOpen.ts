import { create } from 'zustand';

/** Whether the command palette is showing. Set by the open-palette shortcut and closed by the palette itself. */
interface PaletteOpenState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useCommandPaletteOpen = create<PaletteOpenState>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/** Whether the keyboard shortcuts list is showing. Opened by Ctrl+/ or from the command list. */
export const useShortcutsListOpen = create<PaletteOpenState>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/** Whether the Windows app's window layouts sheet is showing (View > Window layouts). */
export const useLayoutsSheetOpen = create<PaletteOpenState>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));
