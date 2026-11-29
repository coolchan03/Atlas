/**
 * One tap after a meeting: the minutes (saved as a document), the follow-ups as review cards, a reminder for every item with a day still
 * ahead, and a follow-up email written from what was heard. All of it is made by code from the transcript, so it needs no model, works
 * off-grid and never adds a task nobody said. Running it twice does not double anything (cards, reminders and the document are matched).
 */
import { useArtifacts } from '../artifacts/store';
import { cardsFromActionItems } from '../cards/cards';
import { useCards } from '../cards/store';
import { findActionItems, type ActionItem } from '../atlasRecorder/actionItems';
import type { Recording } from '../atlasRecorder/store';
import { saveReminder } from '../schedule/reminders';
import { useSchedule } from '../schedule/store';
import { buildMinutes, minutesMarkdown, type Minutes } from './minutes';

export interface MeetingPack { documentId: string; actionItems: number; cardsAdded: number; remindersSet: number; email: { subject: string; body: string } }

const day = (t: number): string => new Date(t).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

/** The follow-up email: what was decided, who does what by when, and the open questions. Plain and short, ready for the person to edit. */
export function emailDraft(title: string, minutes: Minutes, items: ActionItem[]): { subject: string; body: string } {
  const lines = [`Hi all,`, '', `Thanks for joining ${title}. A short summary:`];
  if (minutes.decisions.length) lines.push('', 'Decisions', ...minutes.decisions.slice(0, 8).map((d) => `- ${d}`));
  if (items.length) lines.push('', 'Who does what', ...items.slice(0, 12).map((a) => `- ${a.owner}: ${a.text}${a.due && !/\b(by|before|on)\b/i.test(a.text) ? ` (by ${day(a.due)})` : a.due ? ` (${day(a.due)})` : ''}`));
  // A question that was really a request ('can you book the room?') is already in the list above.
  const open = minutes.questions.filter((q) => !items.some((a) => a.heard.includes(q) || q.includes(a.heard)));
  if (open.length) lines.push('', 'Still open', ...open.slice(0, 5).map((q) => `- ${q}`));
  if (!minutes.decisions.length && !items.length && !open.length) lines.push('', 'No decisions or action items were noted.');
  lines.push('', 'Tell me if I missed or got anything wrong.', '', 'Thanks');
  return { subject: `Follow-up: ${title}`, body: lines.join('\n') };
}

export function makeMeetingPack(rec: Recording, now = Date.now()): MeetingPack {
  const utterances = rec.utterances ?? [];
  if (!utterances.length) throw new Error('This recording has no transcript yet.');
  const names = rec.speakerNames ?? {};
  const minutes = buildMinutes(utterances, names, now);
  const items = findActionItems(utterances, names, Date.parse(rec.createdAt) || now);
  const docTitle = `Minutes: ${rec.title.slice(0, 60)}`;
  const data = JSON.stringify({ text: minutesMarkdown(rec.title, minutes) });
  const existing = useArtifacts.getState().find({ kind: 'document', text: docTitle }).find((a) => a.title === docTitle);
  const documentId = existing ? (useArtifacts.getState().update(existing.id, { data, note: 'made again from the recording' }), existing.id) : useArtifacts.getState().create({ kind: 'document', title: docTitle, data }).id;
  const cardsAdded = useCards.getState().add(`Meeting "${rec.title.slice(0, 40)}"`, 'meeting', cardsFromActionItems(items, rec.title));
  const have = new Set(useSchedule.getState().tasks.map((t) => `${t.name}|${t.onceAt}`));
  let remindersSet = 0;
  for (const a of items.filter((x) => x.due && x.due > now)) {
    const text = `${a.text} (${a.owner})`;
    if (have.has(`${text.slice(0, 60)}|${a.due}`)) continue;
    const d = new Date(a.due as number);
    saveReminder({ text, repeat: 'once', hour: d.getHours(), minute: d.getMinutes(), onceAt: a.due });
    remindersSet++;
  }
  return { documentId, actionItems: items.length, cardsAdded, remindersSet, email: emailDraft(rec.title, minutes, items) };
}
