/**
 * Study materials for the language tutor. Files or pasted notes are saved as a document in the
 * Learn a language project, so the tutor's chats and the in-lesson tutor use the material as
 * context. The list is kept on this device between launches.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LANGUAGE_PROJECT_ID } from './tutor';

export const TUTOR_MATERIALS_STORAGE_KEY = 'atlas-language-materials-v1';
export const MAX_TUTOR_MATERIAL_CHARS = 120000;
export const MIN_TUTOR_MATERIAL_CHARS = 20;
export const TUTOR_MATERIAL_DOC_PREFIX = 'Tutor material - ';

export interface TutorMaterial {
  id: string;
  title: string;
  sourceName: string;
  text: string;
  docId: number;
  createdAt: number;
}

interface TutorMaterialsState {
  materials: TutorMaterial[];
  add: (material: TutorMaterial) => void;
  remove: (id: string) => void;
}

export const initialTutorMaterialsState = (): Pick<TutorMaterialsState, 'materials'> => ({ materials: [] });

/** Stored study materials for the Learn a language project. Kept on this device only. */
export const useTutorMaterials = create<TutorMaterialsState>()(
  persist(
    (set) => ({
      ...initialTutorMaterialsState(),
      add: (material) => set((state) => ({ materials: [...state.materials, material] })),
      remove: (id) => set((state) => ({ materials: state.materials.filter((material) => material.id !== id) })),
    }),
    {
      name: TUTOR_MATERIALS_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      partialize: (state) => ({ materials: state.materials }),
    },
  ),
);

let materialSequence = 0;

function nextMaterialId(existing: Set<string>): string {
  let id = '';
  do {
    materialSequence += 1;
    id = `tm-${Date.now().toString(36)}-${materialSequence}`;
  } while (existing.has(id));
  return id;
}

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text);

/** Normalises text without removing meaning. */
export function cleanTutorMaterialText(text: string): string {
  return String(text ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
}

/** A short plain error when the material is empty or too short, or null when it is usable. */
export function validateTutorMaterialText(text: string): string | null {
  const clean = cleanTutorMaterialText(text);
  if (!clean) return 'Add some text first.';
  if (clean.length < MIN_TUTOR_MATERIAL_CHARS) return 'That text is too short. Add more words so your tutor has something to use.';
  return null;
}

/** A simple title from the person's title, the file name, or the start of the text. */
export function tutorMaterialTitle(input: { title?: string; sourceName?: string; text: string }): string {
  const given = (input.title ?? '').replace(/\s+/g, ' ').trim();
  if (given) return clip(given, 70);
  const source = (input.sourceName ?? '').replace(/\.[a-z0-9]{1,6}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (source && !/^(pasted notes?|notes?|text)$/i.test(source)) return clip(source, 70);
  const clean = cleanTutorMaterialText(input.text);
  const words = clean.split(/\s+/).filter(Boolean).slice(0, 7).join(' ');
  if (!words) return 'My notes';
  return clip(words.charAt(0).toUpperCase() + words.slice(1), 70);
}

/** The project document name for a material. */
export const tutorMaterialDocName = (title: string): string =>
  `${TUTOR_MATERIAL_DOC_PREFIX}${String(title ?? '').replace(/[\\/\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70) || 'Study notes'}`;

function uniqueTitle(base: string, existing: TutorMaterial[]): string {
  const taken = new Set(existing.map((material) => material.title.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${base} (${n})`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} (${Date.now().toString(36)})`;
}

async function saveToTutorProject(title: string, text: string): Promise<number> {
  const { ragService } = require('../services/rag') as typeof import('../services/rag');
  return ragService.saveProjectNote({
    projectId: LANGUAGE_PROJECT_ID,
    name: tutorMaterialDocName(title),
    text,
    mode: 'replace',
  });
}

function plainSaveError(error: unknown): string {
  const detail = error instanceof Error ? error.message.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
  return detail ? `Atlantis could not save this material for your tutor. ${detail}` : 'Atlantis could not save this material for your tutor. Try again.';
}

export type AddTutorMaterialResult =
  | { ok: true; material: TutorMaterial }
  | { ok: false; error: string };

/**
 * Saves a material as a project document, then keeps it in the local list. If the project save fails,
 * the material is not kept, so the tutor's list and the tutor's context stay in step.
 */
export async function addTutorMaterial(input: { title?: string; text: string; sourceName?: string }): Promise<AddTutorMaterialResult> {
  const problem = validateTutorMaterialText(input.text);
  if (problem) return { ok: false, error: problem };
  const clean = cleanTutorMaterialText(input.text);
  const text = clean.length > MAX_TUTOR_MATERIAL_CHARS ? clean.slice(0, MAX_TUTOR_MATERIAL_CHARS) : clean;
  const existing = useTutorMaterials.getState().materials;
  const title = uniqueTitle(tutorMaterialTitle({ title: input.title, sourceName: input.sourceName, text }), existing);
  let docId: number;
  try {
    docId = await saveToTutorProject(title, text);
  } catch (error) {
    return { ok: false, error: plainSaveError(error) };
  }
  const material: TutorMaterial = {
    id: nextMaterialId(new Set(existing.map((item) => item.id))),
    title,
    sourceName: clip((input.sourceName ?? '').trim() || (input.title ? 'Pasted notes' : 'Notes'), 100),
    text,
    docId,
    createdAt: Date.now(),
  };
  useTutorMaterials.getState().add(material);
  return { ok: true, material };
}

export type RemoveTutorMaterialResult = { ok: true } | { ok: false; error: string };

/** Deletes the project document and removes the material from the local list. */
export async function removeTutorMaterial(id: string): Promise<RemoveTutorMaterialResult> {
  const material = useTutorMaterials.getState().materials.find((item) => item.id === id);
  if (!material) return { ok: true };
  try {
    const { ragService } = require('../services/rag') as typeof import('../services/rag');
    if (Number.isFinite(material.docId)) await ragService.deleteDocument(material.docId);
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
    return { ok: false, error: detail ? `Atlantis could not remove this material from the tutor project. ${detail}` : 'Atlantis could not remove this material from the tutor project. Try again.' };
  }
  useTutorMaterials.getState().remove(id);
  return { ok: true };
}

/** Bounded material text for prompts outside project retrieval (for example the in-lesson Help tab). */
export function tutorMaterialsContext(materials: TutorMaterial[], maxChars = 3000): string {
  if (!materials.length) return '';
  const header = "STUDY MATERIALS (the person's own materials; use only these facts when they fit):\n";
  const blocks: string[] = [];
  let used = header.length;
  for (const material of materials) {
    const label = `MATERIAL: ${material.title}\n`;
    const room = maxChars - used - label.length;
    if (room < 10) break;
    const flat = cleanTutorMaterialText(material.text).replace(/\n+/g, ' ');
    const piece = flat.length > room ? `${flat.slice(0, Math.max(0, room - 1))}…` : flat;
    blocks.push(`${label}${piece}`);
    used += label.length + piece.length + 2;
  }
  if (!blocks.length) return '';
  const text = `${header}${blocks.join('\n\n')}`;
  return text.length > maxChars ? `${text.slice(0, Math.max(0, maxChars - 1))}…` : text;
}
