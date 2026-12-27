/**
 * Market Research starter project lifecycle (S3-02). One starter project is offered once unless the person hides it.
 * Hide archives the project instead of deleting it, so files, chats and notes are never lost. A project the person
 * deletes by hand is not recreated. State is kept on this device in AsyncStorage; it is not part of a backup.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import RNFS from 'react-native-fs';
import { ragService } from '../services/rag';
import { useProjectStore } from '../stores/projectStore';
import { writeProjectSetupFiles } from '../projects/projectSetupWriter';
import {
  MARKET_RESEARCH_PROJECT_ID,
  MARKET_RESEARCH_PROJECT_NAME,
  MARKET_RESEARCH_PROTOCOL_DOC,
  MARKET_RESEARCH_PROTOCOL_FILE,
  MARKET_RESEARCH_TEMPLATE,
} from './template';

export const MARKET_RESEARCH_STARTER_KEY = 'atlas-market-research-starter';

export interface MarketResearchStarterState {
  /** False after the person hides the starter. True when offered or restored. */
  enabled: boolean;
  /** True once the starter was created (or hidden) so a later hand delete is respected. */
  installed: boolean;
  updatedAt: string;
}

export type EnsureStarterResult =
  | { status: 'created'; projectId: string }
  | { status: 'existing'; projectId: string }
  | { status: 'hidden'; projectId: null }
  | { status: 'deleted'; projectId: null };

export interface StarterDeps {
  /** Skip writing the protocol and notes documents (used by fast tests and by callers that only need the project). */
  writeDocs?: boolean;
}

async function readStored(): Promise<Partial<MarketResearchStarterState> | null> {
  try {
    const raw = await AsyncStorage.getItem(MARKET_RESEARCH_STARTER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed as Partial<MarketResearchStarterState> : null;
  } catch {
    return null;
  }
}

async function writeStored(state: MarketResearchStarterState): Promise<void> {
  await AsyncStorage.setItem(MARKET_RESEARCH_STARTER_KEY, JSON.stringify(state));
}

/** The saved starter state, or null when the starter was never offered on this device. */
export async function readMarketResearchStarterState(): Promise<MarketResearchStarterState | null> {
  const raw = await readStored();
  if (!raw || typeof raw.enabled !== 'boolean' || typeof raw.installed !== 'boolean') return null;
  return { enabled: raw.enabled, installed: raw.installed, updatedAt: String(raw.updatedAt ?? '') };
}

/** True only when the person hid the starter. Before the first offer, or after a hand delete, it is false. */
export async function isMarketResearchStarterHidden(): Promise<boolean> {
  const state = await readMarketResearchStarterState();
  return !!state && !state.enabled;
}

async function writeStarterDocs(projectId: string): Promise<string[]> {
  const written: string[] = [];
  try {
    written.push(...await writeProjectSetupFiles({ id: projectId, kind: MARKET_RESEARCH_TEMPLATE.kind }));
  } catch {
    // The project still works without starter notes. The start card holds the protocol reminder.
  }
  try {
    const dir = `${RNFS.DocumentDirectoryPath}/project_${projectId}`;
    await RNFS.mkdir(dir);
    const path = `${dir}/${MARKET_RESEARCH_PROTOCOL_FILE}`;
    await RNFS.writeFile(path, MARKET_RESEARCH_PROTOCOL_DOC, 'utf8');
    await ragService.indexDocument({ projectId, filePath: path, fileName: MARKET_RESEARCH_PROTOCOL_FILE, fileSize: MARKET_RESEARCH_PROTOCOL_DOC.length });
    written.push(MARKET_RESEARCH_PROTOCOL_FILE);
  } catch {
    // Notes are optional; never fail project creation because a file could not be written.
  }
  return written;
}

function createStarterProject(): string {
  const store = useProjectStore.getState();
  const created = store.createProject({
    name: MARKET_RESEARCH_TEMPLATE.name,
    description: MARKET_RESEARCH_TEMPLATE.description,
    systemPrompt: MARKET_RESEARCH_TEMPLATE.systemPrompt,
    kind: MARKET_RESEARCH_TEMPLATE.kind,
    iconName: MARKET_RESEARCH_TEMPLATE.iconName,
    citeBooks: MARKET_RESEARCH_TEMPLATE.citeBooks,
    verifiedAnswers: MARKET_RESEARCH_TEMPLATE.verifiedAnswers,
    toolPreset: MARKET_RESEARCH_TEMPLATE.toolPreset,
  });
  // createProject makes a random id. The starter needs its stable id so the card, restore and backups find it.
  if (created.id !== MARKET_RESEARCH_PROJECT_ID) {
    useProjectStore.setState((state) => ({
      projects: state.projects.map((p) => (p.id === created.id ? { ...p, id: MARKET_RESEARCH_PROJECT_ID } : p)),
    }));
  }
  return MARKET_RESEARCH_PROJECT_ID;
}

/**
 * Offers the Market Research starter once on this device. It is safe to call on every app start:
 *  - never offered before: create the project and remember it;
 *  - hidden by the person: do nothing;
 *  - created before but now missing (the person deleted it): do not recreate it;
 *  - already there: return it.
 * Call this after the project store has loaded its saved projects.
 */
export async function ensureMarketResearchStarter(deps: StarterDeps = {}): Promise<EnsureStarterResult> {
  const persist = useProjectStore.persist;
  if (persist?.hasHydrated?.() === false) await persist.rehydrate();
  const store = useProjectStore.getState();
  const existing = store.projects.find((p) => p.id === MARKET_RESEARCH_PROJECT_ID);
  const state = await readMarketResearchStarterState();
  if (state && !state.enabled) return { status: 'hidden', projectId: null };
  if (existing) {
    if (!state) await writeStored({ enabled: true, installed: true, updatedAt: new Date().toISOString() });
    if (existing.isArchived) store.updateProject(existing.id, { isArchived: false });
    return { status: 'existing', projectId: existing.id };
  }
  if (state?.installed) return { status: 'deleted', projectId: null };
  const projectId = createStarterProject();
  await writeStored({ enabled: true, installed: true, updatedAt: new Date().toISOString() });
  if (deps.writeDocs !== false) await writeStarterDocs(projectId);
  return { status: 'created', projectId };
}

/**
 * Hides the starter project without deleting anything. The project is archived so its chats, files and notes stay
 * safe; the start card and future app starts leave it alone. Restore brings it back.
 */
export async function hideMarketResearchStarter(): Promise<void> {
  const persist = useProjectStore.persist;
  if (persist?.hasHydrated?.() === false) await persist.rehydrate();
  const store = useProjectStore.getState();
  const existing = store.projects.find((p) => p.id === MARKET_RESEARCH_PROJECT_ID);
  if (existing && !existing.isArchived) store.updateProject(existing.id, { isArchived: true });
  await writeStored({ enabled: false, installed: true, updatedAt: new Date().toISOString() });
}

/**
 * Shows the starter again. If the project is only archived, it is unarchived. If it was deleted, a fresh starter
 * project is created because the person asked for it. Starter docs are written only when a project is created.
 */
export async function restoreMarketResearchStarter(deps: StarterDeps = {}): Promise<EnsureStarterResult> {
  const persist = useProjectStore.persist;
  if (persist?.hasHydrated?.() === false) await persist.rehydrate();
  const store = useProjectStore.getState();
  const existing = store.projects.find((p) => p.id === MARKET_RESEARCH_PROJECT_ID);
  if (existing) {
    if (existing.isArchived) store.updateProject(existing.id, { isArchived: false });
    await writeStored({ enabled: true, installed: true, updatedAt: new Date().toISOString() });
    return { status: 'existing', projectId: existing.id };
  }
  const projectId = createStarterProject();
  await writeStored({ enabled: true, installed: true, updatedAt: new Date().toISOString() });
  if (deps.writeDocs !== false) await writeStarterDocs(projectId);
  return { status: 'created', projectId };
}

/** True when the project is hidden or archived, used by the card and menus. */
export function isStarterProjectArchived(): boolean {
  const project = useProjectStore.getState().projects.find((p) => p.id === MARKET_RESEARCH_PROJECT_ID);
  return !!project?.isArchived;
}

/** Clearing the saved state is only for tests and a full reset; it makes the next ensure offer the starter again. */
export async function resetMarketResearchStarter(): Promise<void> {
  await AsyncStorage.removeItem(MARKET_RESEARCH_STARTER_KEY);
}

/** Name exported for tests and menus that label the starter. */
export const MARKET_RESEARCH_STARTER_NAME = MARKET_RESEARCH_PROJECT_NAME;
