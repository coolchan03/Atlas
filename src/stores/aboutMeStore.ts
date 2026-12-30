import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { memoryMode, memoryRule, pruneMemoryRules, type MemoryMode, type MemoryRule, type MemoryRules } from '../services/memorySelection';

/** What the person tells the assistant about themselves, one box per kind of fact so each is easy to fill in and change. */
export interface AboutMe {
  name: string;
  age: string;
  work: string;
  helpWith: string;
  interests: string;
  notes: string;
}
export const ABOUT_FIELDS: Array<{ key: keyof AboutMe; label: string; placeholder: string; multiline?: boolean }> = [
  { key: 'age', label: 'Age', placeholder: 'e.g. 34 (optional)' },
  { key: 'work', label: 'What you do', placeholder: 'Job, studies, or what fills your days', multiline: true },
  { key: 'helpWith', label: 'How I can help you', placeholder: 'e.g. plan my week, explain things simply, keep me on track', multiline: true },
  { key: 'interests', label: 'Interests', placeholder: 'Hobbies, topics, teams', multiline: true },
  { key: 'notes', label: 'Anything else', placeholder: 'Allergies, family, preferences, anything I should always know', multiline: true },
];
/** Lasting facts kept. A long profile pasted in comes in as many facts, so there is room for it; each message still uses only the facts that fit it. */
export const MAX_MEMORIES = 300;
export const EMPTY_ABOUT: AboutMe = { name: '', age: '', work: '', helpWith: '', interests: '', notes: '' };

interface State {
  about: AboutMe;
  /** Lasting facts the assistant saved with the remember tool when no agent was selected. */
  memories: string[];
  memoryMode: MemoryMode;
  memoryRules: MemoryRules;
  allowRemoteMemories: boolean;
  /** Short memory and knowledge notes in prompts, so small models answer sooner. */
  compactMemory: boolean;
  setCompactMemory: (on: boolean) => void;
  /** Replaces the whole list, keeping the rules of facts that are still in it. */
  setMemories: (facts: string[]) => void;
  setMemoryMode: (mode: MemoryMode) => void;
  setMemoryRule: (fact: string, rule?: MemoryRule) => void;
  setAllowRemoteMemories: (allow: boolean) => void;
  replaceMemory: (index: number, value: string) => boolean;
  setField: (key: keyof AboutMe, value: string) => void;
  addMemory: (fact: string) => 'saved' | 'exists';
  removeMemory: (index: number) => void;
}

export const useAboutMe = create<State>()(persist((set, get) => ({
  about: EMPTY_ABOUT,
  memories: [],
  memoryMode: 'all',
  memoryRules: {},
  allowRemoteMemories: false,
  compactMemory: false,
  setCompactMemory: on => set({ compactMemory: on === true }),
  setMemories: facts => set(s => {
    const memories = facts.map(f => f.trim().slice(0, 600)).filter(Boolean).slice(-MAX_MEMORIES);
    return { memories, memoryRules: pruneMemoryRules(memories, s.memoryRules) };
  }),
  setMemoryMode: mode => set({ memoryMode: memoryMode(mode) }),
  setAllowRemoteMemories: allow => set({ allowRemoteMemories: allow === true }),
  setMemoryRule: (fact, rule) => set(s => {
    if (!s.memories.includes(fact)) return s;
    const rules = { ...s.memoryRules };
    const valid = memoryRule(rule);
    if (valid) Object.defineProperty(rules, fact, { value: valid, writable: true, enumerable: true, configurable: true });
    else delete rules[fact];
    return { memoryRules: rules };
  }),
  replaceMemory: (index, value) => {
    const current = get();
    const fact = value.trim().slice(0, 600);
    if (!fact || !current.memories[index] || current.memories.some((m, i) => i !== index && m.toLowerCase() === fact.toLowerCase())) return false;
    const old = current.memories[index];
    const memories = current.memories.map((m, i) => i === index ? fact : m);
    const rules = { ...current.memoryRules };
    const previous = Object.prototype.hasOwnProperty.call(rules, old) ? rules[old] : undefined;
    delete rules[old];
    if (previous) Object.defineProperty(rules, fact, { value: previous, enumerable: true, configurable: true, writable: true });
    set({ memories, memoryRules: pruneMemoryRules(memories, rules) });
    return true;
  },
  setField: (key, value) => set((s) => ({ about: { ...s.about, [key]: value.slice(0, 600) } })),
  addMemory: (fact) => {
    const f = fact.trim().slice(0, 600);
    if (!f) throw new Error('A remembered fact cannot be empty.');
    if (get().memories.some((m) => m.toLowerCase() === f.toLowerCase())) return 'exists';
    set(s => {
      const memories = [...s.memories, f].slice(-MAX_MEMORIES);
      return { memories, memoryRules: pruneMemoryRules(memories, s.memoryRules) };
    });
    return 'saved';
  },
  removeMemory: index => set(s => {
    const memories = s.memories.filter((_, i) => i !== index);
    return { memories, memoryRules: pruneMemoryRules(memories, s.memoryRules) };
  }),
}), {
  name: 'atlas-about-me',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: s => ({ about: s.about, memories: s.memories, memoryMode: s.memoryMode, memoryRules: s.memoryRules, allowRemoteMemories: s.allowRemoteMemories, compactMemory: s.compactMemory }),
  merge: (saved, current) => {
    const old = (saved ?? {}) as Partial<State>;
    const memories = Array.isArray(old.memories) ? old.memories.filter((m): m is string => typeof m === 'string' && !!m.trim()).slice(-MAX_MEMORIES) : [];
    return { ...current, about: { ...EMPTY_ABOUT, ...old.about }, memories,
      memoryMode: memoryMode(old.memoryMode), memoryRules: pruneMemoryRules(memories, old.memoryRules), allowRemoteMemories: old.allowRemoteMemories === true, compactMemory: old.compactMemory === true };
  },
}));

/** The prompt note about the user, or '' when nothing is filled in. `fallbackName` is the older Settings > Your name. */
export function aboutMeNote(about: AboutMe, memories: string[], fallbackName = ''): string {
  const lines = [
    (about.name || fallbackName).trim() && `Name: ${(about.name || fallbackName).trim()}`,
    about.age.trim() && `Age: ${about.age.trim()}`,
    about.work.trim() && `What they do: ${about.work.trim()}`,
    about.helpWith.trim() && `How they want you to help: ${about.helpWith.trim()}`,
    about.interests.trim() && `Interests: ${about.interests.trim()}`,
    about.notes.trim() && `Also: ${about.notes.trim()}`,
    ...memories.map((m) => `Remembered: ${m}`),
  ].filter(Boolean);
  if (!lines.length) return '';
  return `\n\nABOUT THE USER (they told you this; use it naturally when it helps, never recite it):\n${lines.join('\n')}`;
}
