/** The AI's part of teach-back: notes on a topic, and a kind note with one question about the first missed point. The covered/missed list is from code and is not changed here. */
import { askShaped } from '../study/engine';
import type { PointCheck } from './coverage';

export type Listener = 'friend' | 'child' | 'examiner' | 'client';

export const LISTENERS: Array<{ id: Listener; label: string; voice: string }> = [
  { id: 'friend', label: 'A friend', voice: 'Speak as a curious friend who wants to understand.' },
  { id: 'child', label: 'A child', voice: 'Speak as a ten year old: ask in very simple words and ask for an everyday example.' },
  { id: 'examiner', label: 'An examiner', voice: 'Speak as a fair examiner: be precise and ask for the exact term, cause or number.' },
  { id: 'client', label: 'A client', voice: 'Speak as a client with no background in this: ask what it means for them in practice.' },
];

const SYSTEM = `You are a kind tutor. A student explained a topic and missed some points of the source. In two or three plain sentences, say what they did well, then ask one question that leads them to the first missed point without giving the answer away. Do not mention points that were covered as missing.`;

const NOTES = `Write short study notes on the topic: six to eight plain sentences, each one a separate fact or step a learner should be able to explain. No headings, no lists, no introduction.`;

export async function notesOnTopic(topic: string, ask: typeof askShaped = askShaped): Promise<string> {
  const notes = (await ask(NOTES, `Topic: ${topic}`, { label: 'Writing study notes', maxTokens: 500 })).trim();
  if (notes.length < 80) throw new Error('The model wrote too little about that. Try a more exact topic.');
  return notes;
}

/** The tutor's note, or fixed words when there is nothing missed or the AI's note is empty. */
export async function tutorNote(checks: PointCheck[], listener: Listener = 'friend', ask: typeof askShaped = askShaped): Promise<string> {
  const missed = checks.filter((c) => !c.covered);
  if (!missed.length) return 'You covered every key point. Try explaining it to someone else, or without looking at the source.';
  const got = checks.filter((c) => c.covered).map((c) => `- ${c.point}`).join('\n') || '(none)';
  const voice = LISTENERS.find((l) => l.id === listener)!.voice;
  const out = (await ask(`${SYSTEM} ${voice}`, `Points the student covered:\n${got}\n\nPoints missed:\n${missed.map((c) => '- '.concat(String(c.point))).join('\n')}\n\nTutor:`, { label: 'Writing tutor feedback', maxTokens: 160 })).trim();
  return out.length >= 20 ? out : `Look again at this point and try once more: ${missed[0].point}`;
}
