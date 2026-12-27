/**
 * Skills matched by meaning, used automatically with no question. A skill that shares words with the message is picked by the
 * keyword matcher. Otherwise, when the on-device embedding model is already loaded, it compares the message with each skill's
 * name and description and uses a close match on its own. Skills add instructions only; they are not tools and grant no
 * permissions. With no embedding model, or nothing close, nothing is added. Pure parts (cosine, the threshold) are tested on
 * their own; the embedding model is the device boundary.
 */
import { embeddingService } from '../services/rag/embedding';
import type { Skill } from './skillsStore';
import { pickSkill } from './selectSkills';

/** How close a skill's meaning must be to the message. Sentence embeddings of related text usually score about 0.4 to 0.7. */
export const MEANING_MIN = 0.45;

export function cosine(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0; let na = 0; let nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na === 0 || nb === 0 ? 0 : dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** What a skill is about, as the text that is embedded. */
export const skillMeaningText = (s: Pick<Skill, 'name' | 'description'>): string => `${s.name.replace(/-/g, ' ')}: ${s.description}`;

const skillVectors = new Map<string, number[]>();

async function vectorFor(s: Skill): Promise<number[]> {
  const key = skillMeaningText(s);
  const known = skillVectors.get(key);
  if (known) return known;
  const vector = await embeddingService.embed(key);
  skillVectors.set(key, vector);
  return vector;
}

/** The enabled skill whose meaning is closest to the message, when it clears MEANING_MIN. Null when the model cannot run. */
export async function skillByMeaning(message: string, skills: Skill[]): Promise<Skill | undefined> {
  const candidates = skills.filter((s) => s.enabled && s.description?.trim());
  if (candidates.length === 0 || message.trim().split(/\s+/).length < 2) return undefined;
  // Only when the embedding model is already in memory (retrieval loads it): loading it here would slow every chat turn.
  if (!embeddingService.isLoaded()) return undefined;
  try {
    const query = await embeddingService.embed(message);
    let best: Skill | undefined;
    let bestScore = MEANING_MIN;
    for (const s of candidates) {
      const score = cosine(query, await vectorFor(s));
      if (score >= bestScore) { best = s; bestScore = score; }
    }
    return best;
  } catch {
    return undefined; // no embedding model on this phone right now: keyword matching still works
  }
}

/**
 * The skill to use for a chat message that no keyword picked: the closest enabled skill by meaning, used automatically. A keyword
 * match returns undefined here (skillsNote already picks it).
 */
export async function approvedSkillFor(message: string, skills: Skill[], specialist: string[] = []): Promise<Skill | undefined> {
  if (pickSkill(message, skills, specialist)) return undefined;
  return skillByMeaning(message, skills);
}
