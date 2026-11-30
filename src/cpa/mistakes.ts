/**
 * What the person keeps getting wrong in an exam's practice questions, read from their own results: for each topic, how many of the
 * questions tried were wrong the last time, how many wrong answers in all, and one of the most-missed questions. It is put in front of the
 * AI in the exam's project chats, so the error-review and recap skills work from real mistakes instead of asking the person to list them.
 * Pure apart from reading the stores, so it is tested without a device.
 */
import { useExerciseStore, type Exercise, type Progress } from '../study/exercises';
import { examCodesForProject } from '../skills/projectSkills';
import type { ExamCode } from './blueprints';
import { projectIdsFor } from './progress';
import { useCpa } from './store';

interface TopicMistakes { topic: string; tried: number; wrongLast: number; timesWrong: number; sample: string }
const MAX_TOPICS = 6;

/** The topics with mistakes, worst first: most questions wrong last time, then most wrong answers in all. */
function examMistakes(args: { code: ExamCode; projectId?: string; exercises: Exercise[]; progress: Record<string, Progress> }): TopicMistakes[] {
  const { code, projectId, exercises, progress } = args;
  const ids = projectIdsFor(projectId);
  const mine = exercises.filter((e) => e.examCode === code || (!e.examCode && !!e.projectId && ids.includes(e.projectId)));
  const byTopic = new Map<string, Exercise[]>();
  for (const e of mine) if ((progress[e.id]?.attempts ?? 0) > 0) { const t = e.topic ?? 'General'; byTopic.set(t, [...(byTopic.get(t) ?? []), e]); }
  const rows: TopicMistakes[] = [];
  for (const [topic, tried] of byTopic) {
    const wrong = (e: Exercise) => Math.max(0, (progress[e.id]?.attempts ?? 0) - (progress[e.id]?.correct ?? 0));
    const timesWrong = tried.reduce((n, e) => n + wrong(e), 0);
    if (!timesWrong) continue;
    const worst = tried.slice().sort((a, b) => wrong(b) - wrong(a))[0];
    rows.push({ topic, tried: tried.length, wrongLast: tried.filter((e) => progress[e.id]?.last === false).length, timesWrong, sample: String(worst.prompt ?? '').replace(/\s+/g, ' ').slice(0, 90) });
  }
  return rows.sort((a, b) => b.wrongLast - a.wrongLast || b.timesWrong - a.timesWrong).slice(0, MAX_TOPICS);
}

/** The note for a chat in an exam's project: the person's real mistakes, or nothing when there are none or it is not an exam's project. */
export function mistakesNote(projectId: string | null | undefined): string {
  const codes = examCodesForProject(projectId);
  if (!codes.length || !projectId) return '';
  const { exercises, progress } = useExerciseStore.getState();
  // Questions with no exam tag match every exam in a shared project: a topic and question already listed is not listed again for the next exam.
  const seen = new Set<string>();
  const lines = codes.flatMap((code) => examMistakes({ code, projectId: useCpa.getState().exams[code]?.projectId ?? projectId, exercises: Object.values(exercises), progress })
    .filter((m) => { const key = `${m.topic}|${m.sample}`; return !seen.has(key) && !!seen.add(key); })
    .map((m) => `- ${code}, ${m.topic}: ${m.wrongLast} of ${m.tried} wrong the last time, ${m.timesWrong} wrong answers in all. Most missed: "${m.sample}"`));
  return lines.length ? `\n\nTHE PERSON'S PRACTICE MISTAKES SO FAR (from their own practice questions; use them when they ask what to work on or review their errors):\n${lines.slice(0, MAX_TOPICS).join('\n')}` : '';
}
