import { useLearningStore } from './store';
import { NO_AGENT } from './agents';

/** The lesson text behind a name shown on a reply: "General", or an expert's name. Empty when nothing is saved for it. */
export function lessonTextFor(name: string): string {
  const learning = useLearningStore.getState();
  const id = name === 'General' ? NO_AGENT : learning.experts.find((e) => e.name === name)?.id;
  return id ? (learning.get(id).lessons ?? '').trim() : '';
}
