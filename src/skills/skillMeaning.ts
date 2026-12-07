/**
 * Skills matched by meaning, and asked about before they are used. A skill that shares words with the message is used as before, with no
 * question. Otherwise, when the on-device embedding model is already loaded, it compares the message with each skill's name and description; a close match is put
 * to the person ("Use the skill X for this?") and only a yes adds its instructions. With no embedding model, or nothing close, nothing
 * is suggested. Pure parts (cosine, the threshold) are tested on their own; the embedding model is the device boundary.
 */
import { Alert } from 'react-native';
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

/** Asks the person whether a skill applies to this message. Resolves true only on a yes. */
export function askToUseSkill(skill: Skill): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      `Use the skill "${skill.name}" for this?`,
      skill.description,
      [
        { text: 'Not this time', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Use it', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/**
 * The skill to use for a chat message that no keyword picked: the one the person says yes to, or undefined. A keyword match returns
 * undefined here (it is used without a question, through skillsNote).
 */
export async function approvedSkillFor(message: string, skills: Skill[], specialist: string[] = []): Promise<Skill | undefined> {
  if (pickSkill(message, skills, specialist)) return undefined;
  const guess = await skillByMeaning(message, skills);
  if (!guess) return undefined;
  return (await askToUseSkill(guess)) ? guess : undefined;
}
