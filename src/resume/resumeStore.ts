/** The resumes and CVs the person keeps in Atlas, so one upload serves every job form and every tool that needs it. */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ResumeKind = 'resume' | 'cv';
export interface ResumeFile {
  id: string;
  kind: ResumeKind;
  name: string;
  /** The saved copy inside Atlas. */
  uri: string;
  /** The words in the file, kept so the tools work without opening it again. */
  text: string;
  addedAt: number;
  /** Where a copy sits in the phone's Downloads folder, once saved there for a website's file chooser. */
  sharedPath?: string;
  /** What should change, read from the file when it was added. Absent until a review has run. */
  changes?: string[];
}

export const MAX_RESUME_TEXT = 60_000;
export const MAX_RESUME_FILES = 12;

interface ResumeState {
  files: ResumeFile[];
  add: (file: Omit<ResumeFile, 'id' | 'addedAt'>) => string;
  remove: (id: string) => void;
  setSharedPath: (id: string, path: string) => void;
  setChanges: (id: string, changes: string[]) => void;
  /** The resume the person chose to use: Resume tools and new job kits read this one. */
  inUseId: string | null;
  setInUse: (id: string) => void;
}

export const useResumeFiles = create<ResumeState>()(persist((set, get) => ({
  files: [],
  inUseId: null,
  setInUse: (id) => set({ inUseId: id }),
  add: (file) => {
    const id = `resume-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const next: ResumeFile = { ...file, text: file.text.slice(0, MAX_RESUME_TEXT), id, addedAt: Date.now() };
    set({ files: [next, ...get().files].slice(0, MAX_RESUME_FILES) });
    return id;
  },
  remove: (id) => set((s) => {
    const files = s.files.filter((f) => f.id !== id);
    const inUseId = s.inUseId === id ? (files[0]?.id ?? null) : s.inUseId;
    return { files, inUseId };
  }),
  setSharedPath: (id, path) => set((s) => ({ files: s.files.map((f) => (f.id === id ? { ...f, sharedPath: path } : f)) })),
  setChanges: (id, changes) => set((s) => ({ files: s.files.map((f) => (f.id === id ? { ...f, changes } : f)) })),
}), {
  name: 'atlas-resume-files',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ files: s.files, inUseId: s.inUseId }),
}));

/** Guesses CV from the file name; the person can read the label and re-upload if it is wrong. */
export function kindFromName(name: string): ResumeKind {
  return /(^|[^a-z])(cv|curriculum)([^a-z]|$)/i.test(name) ? 'cv' : 'resume';
}

/** One line the browser tool can hand the model when a form may ask for a file. */
export function resumeNote(files: ResumeFile[]): string {
  if (!files.length) return '';
  const first = files[0];
  const where = first.sharedPath ? `a copy is in the phone's Downloads folder as "${first.name}"` : 'it has not been saved to Downloads yet';
  return `The person keeps ${files.length === 1 ? 'a' : files.length} resume${files.length === 1 ? '' : 's'} or CV${files.length === 1 ? '' : 's'} in Atlantis (latest: "${first.name}"; ${where}). If the page has a file upload field, tell them to tap it and pick that file; Atlantis cannot choose the file for them.`;
}
