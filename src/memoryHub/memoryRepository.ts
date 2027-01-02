/** Local persistence and CRUD for the Memory hub. Corrupt storage never crashes the app; it loads as empty. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MEMORY_LIMITS, createMemoryEntry, exportMemoriesJson, importMemoriesJson, parseMemoryEntry, searchMemories,
  updateMemoryEntry, validateMemoryList, type CreateMemoryInput, type MemoryEntry, type MemoryQuery, type SemanticRanker,
} from './memoryModel';

export const MEMORY_STORAGE_KEY = 'atlas-memory-hub-v1';

export interface KeyValueStorage { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }
export interface MemoryStorage { load(): Promise<MemoryEntry[]>; save(entries: MemoryEntry[]): Promise<void> }

export function createMemoryStorage(storage: KeyValueStorage = AsyncStorage, key = MEMORY_STORAGE_KEY): MemoryStorage {
  return {
    async load() {
      try {
        const raw = await storage.getItem(key);
        if (!raw) return [];
        return validateMemoryList(raw);
      } catch { return []; }
    },
    async save(entries) {
      const clean = validateMemoryList(entries).slice(0, MEMORY_LIMITS.maxEntries);
      await storage.setItem(key, JSON.stringify({ version: 1, memories: clean }));
    },
  };
}

/** In-memory repository with optional saving. Useful for tests and for screens that already loaded entries. */
export class MemoryRepository {
  private entries: MemoryEntry[];
  constructor(private readonly storage?: MemoryStorage, initial: MemoryEntry[] = []) {
    this.entries = initial;
  }
  static async open(storage: MemoryStorage): Promise<MemoryRepository> {
    return new MemoryRepository(storage, await storage.load());
  }
  list(): MemoryEntry[] { return [...this.entries]; }
  async refresh(): Promise<MemoryEntry[]> {
    if (this.storage) this.entries = await this.storage.load();
    return this.list();
  }
  async save(): Promise<void> { if (this.storage) await this.storage.save(this.entries); }
  private async persist(): Promise<void> { if (this.storage) await this.storage.save(this.entries); }
  async add(input: CreateMemoryInput): Promise<MemoryEntry> {
    if (this.entries.length >= MEMORY_LIMITS.maxEntries) throw new Error(`The memory hub already holds ${MEMORY_LIMITS.maxEntries} entries. Delete one first.`);
    const entry = createMemoryEntry(input);
    this.entries = [entry, ...this.entries];
    await this.persist();
    return entry;
  }
  async update(id: string, patch: Parameters<typeof updateMemoryEntry>[1], now = Date.now()): Promise<MemoryEntry> {
    const existing = this.entries.find((entry) => entry.id === id);
    if (!existing) throw new Error('That memory no longer exists.');
    const next = updateMemoryEntry(existing, patch, now);
    this.entries = this.entries.map((entry) => entry.id === id ? next : entry);
    await this.persist();
    return next;
  }
  async remove(id: string): Promise<boolean> {
    const next = this.entries.filter((entry) => entry.id !== id);
    if (next.length === this.entries.length) return false;
    this.entries = next;
    await this.persist();
    return true;
  }
  async search(options: MemoryQuery & { semanticRanker?: SemanticRanker } = {}): Promise<MemoryEntry[]> {
    return searchMemories(this.entries, options);
  }
  exportJson(now = Date.now()): string { return exportMemoriesJson(this.entries, now); }
  async importJson(text: string, now = Date.now()): Promise<MemoryEntry[]> {
    const imported = importMemoriesJson(text, now);
    const existingIds = new Set(this.entries.map((entry) => entry.id));
    if (existingIds.size + imported.length > MEMORY_LIMITS.maxEntries) throw new Error('Importing would exceed the memory limit. Delete some entries first.');
    let counter = 0;
    const normalized = imported.map((entry) => {
      if (!existingIds.has(entry.id)) { existingIds.add(entry.id); return entry; }
      counter += 1;
      const id = `${entry.id}-imported-${counter}`;
      return parseMemoryEntry({ ...entry, id });
    });
    this.entries = [...normalized, ...this.entries];
    await this.persist();
    return normalized;
  }
}
