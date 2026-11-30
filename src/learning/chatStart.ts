/**
 * Starting a big learning task from a chat, in one step. The AI describes the task and calls the learn_task tool; after the person
 * says yes, Atlas makes a subject for it, sets the task, and starts the learning cycle (research, a report for each question, a judge
 * and a manager checking every report, lessons kept for what passes). Nothing starts without the person's yes, and only one task
 * learns at a time. What was learned is found under Teach the AI, where it can be stopped.
 */
import { confirm } from '../atlasTools/deviceTools';
import { isLearning, startLearning } from './engine';
import { useLearningStore } from './store';

const SKIP = new Set(['the', 'and', 'for', 'with', 'about', 'learn', 'study', 'how', 'to', 'of', 'in', 'on', 'a', 'an', 'my', 'me', 'become', 'expert', 'get', 'better', 'at']);
/** A short subject name from the task: its first few meaningful words. */
function subjectName(task: string): string {
  const words = task.split(/[^A-Za-z0-9']+/).filter((w) => w.length > 1 && !SKIP.has(w.toLowerCase())).slice(0, 4);
  const name = words.join(' ');
  return (name ? name.charAt(0).toUpperCase() + name.slice(1) : 'New subject').slice(0, 40);
}

/** The learn_task tool. Throws a plain message the AI can act on; returns what happened for the AI to tell the person. @public Reached by name through require() in the tool handler. */
export async function learnTask(args: Record<string, unknown>, ctx: { projectId?: string }): Promise<string> {
  const task = String(args.task ?? '').replace(/\s+/g, ' ').trim();
  if (task.length < 15) throw new Error('Describe the task in a sentence or two: what to become good at, and for what.');
  if (isLearning()) throw new Error('Atlas is already learning something. It learns one task at a time: stop it under Teach the AI, or wait, then ask again.');
  const name = String(args.subject ?? '').trim().slice(0, 40) || subjectName(task);
  const ok = await confirm('Start learning this?', `Atlas will research and learn:\n\n"${task.slice(0, 300)}"\n\nA judge and a manager check every report, and what passes is saved as lessons. It runs in the background and uses battery. You can stop it under Teach the AI.`, 'Start');
  if (!ok) return 'The person chose not to start it, so nothing was started. Ask what they would change.';
  const store = useLearningStore.getState();
  const id = store.addExpert(name);
  store.setConfig(id, { topic: task, projectId: ctx.projectId ?? '', mode: 'keep' });
  startLearning(id).catch(() => undefined); // runs on; problems show in its log under Teach the AI
  return `Learning started on "${name}". Atlas researches it in the background, a judge and a manager check each report, and what passes is kept as lessons. Tell the person they can watch or stop it under Teach the AI, and that you can use what it learns in later chats.`;
}
