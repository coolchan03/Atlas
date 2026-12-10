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
