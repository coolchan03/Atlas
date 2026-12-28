/** Restores saved imported materials with their covered section ranges and rebuilt offline lessons. */
import {
  cleanMaterialText, coveredRangesOf, isImportedMaterial, lessonFromImportedMaterial, materialLessonTitle, MAX_MATERIAL_SOURCE_CHARS,
} from './materials';
import type { ImportedMaterial, VisualNovelLesson } from './types';

let materialSequence = 0;

/** A new unique material id, checking the ids already in use. */
export function nextMaterialId(existing: Set<string>): string {
  let id = '';
  do {
    materialSequence += 1;
    id = `mat-${Date.now().toString(36)}-${materialSequence}`;
  } while (existing.has(id));
  return id;
}

export interface RestoredMaterials {
  materials: ImportedMaterial[];
  customLessons: VisualNovelLesson[];
}

/** Restores saved imported material and rebuilds each lesson. Drops entries that no longer make a valid lesson. */
export function restoreImportedMaterials(rawMaterials: unknown): RestoredMaterials {
  const materials: ImportedMaterial[] = [];
  const customLessons: VisualNovelLesson[] = [];
  for (const entry of Array.isArray(rawMaterials) ? rawMaterials : []) {
    if (!isImportedMaterial(entry)) continue;
    const clean = cleanMaterialText(entry.text);
    if (!clean) continue;
    const text = clean.length > MAX_MATERIAL_SOURCE_CHARS ? clean.slice(0, MAX_MATERIAL_SOURCE_CHARS) : clean;
    const covered = coveredRangesOf(text, entry.covered);
    const sourceName = (entry.sourceName || (entry.license === 'user' ? 'Pasted notes' : 'Imported file')).slice(0, 100);
    const createdAt = typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt) ? entry.createdAt : 0;
    const material: ImportedMaterial = {
      id: entry.id,
      title: materialLessonTitle({ title: entry.title, sourceName: entry.sourceName, text }),
      sourceName,
      text,
      license: entry.license,
      createdAt,
      lessonId: entry.lessonId || `material-${entry.id}`,
      covered,
    };
    try {
      const lesson = lessonFromImportedMaterial(material);
      const duplicate = materials.some((item) => item.id === material.id) || customLessons.some((item) => item.id === lesson.id);
      if (duplicate) continue;
      materials.push({ ...material, title: lesson.title });
      customLessons.push(lesson);
    } catch { /* Drop a saved material that can no longer make a lesson. */ }
  }
  return { materials, customLessons };
}
