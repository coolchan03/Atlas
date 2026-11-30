/**
 * Meeting minutes by code from a transcript (lines like "Maria: text", or the utterances of a saved recording): who spoke and for how
 * long, the decisions, the open questions, the action items (with the existing recorder's finder), and the topics that came up most.
 * A person or a model only has to read and correct the result.
 */
import { findActionItems } from '../atlasRecorder/actionItems';
import type { Utterance } from '../atlasRecorder/transcript';

export interface Minutes { speakers: Array<{ name: string; words: number; share: number }>; decisions: string[]; questions: string[]; actionItems: Array<{ owner: string; text: string; due?: string }>; topics: string[]; words: number }

const STOP = new Set('the and for that this with have from they will would could should about there their what when which were been just also into than then them some more very like your you are was not but can our out all any one how why who get got let say said yes yeah okay well going think know want need make take time over here those these its it is a an of to in on at by or be as we i he she do so if no my me up'.split(' '));

/** "Name: words" lines to utterances (consecutive lines with no name continue the last speaker). Speaker numbers follow first appearance. */
export function parseTranscript(text: string): { utterances: Utterance[]; names: Record<number, string> } {
  const names: Record<number, string> = {};
  const index = new Map<string, number>();
  const utterances: Utterance[] = [];
  let at = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^\[?(?:\d{1,2}:)?\d{1,2}:\d{2}\]?\s*/.exec(line);
    const body = m ? line.slice(m[0].length) : line;
    const who = /^([A-Z][\w .'-]{0,30}):\s+(.*)$/.exec(body);
    if (who) {
      if (!index.has(who[1])) { index.set(who[1], index.size); names[index.get(who[1])!] = who[1]; }
      utterances.push({ start: at, end: at + 1, speaker: index.get(who[1])!, text: who[2] });
    } else if (utterances.length) utterances[utterances.length - 1].text += ` ${body}`;
    else { index.set('Speaker', 0); names[0] = 'Speaker'; utterances.push({ start: at, end: at + 1, speaker: 0, text: body }); }
    at++;
  }
  return { utterances, names };
}

const DECISION = /\b(we (?:decided|agreed|will go with|are going with|chose|settled on)|decision(?: is|:)|let'?s go with|it'?s settled|approved)\b/i;
const sentences = (t: string): string[] => t.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 8);

export function buildMinutes(utterances: Utterance[], names: Record<number, string>, now = Date.now()): Minutes {
  const words = new Map<number, number>();
  const freq = new Map<string, number>();
  const decisions: string[] = [];
  const questions: string[] = [];
  for (const u of utterances) {
    const n = u.text.split(/\s+/).filter(Boolean).length;
    words.set(u.speaker, (words.get(u.speaker) ?? 0) + n);
    for (const s of sentences(u.text)) {
      if (DECISION.test(s) && decisions.length < 15) decisions.push(s);
      else if (s.endsWith('?') && s.split(/\s+/).length >= 4 && questions.length < 15) questions.push(s);
    }
    for (const w of u.text.toLowerCase().split(/[^a-z]+/)) if (w.length > 3 && !STOP.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  const total = [...words.values()].reduce((a, b) => a + b, 0) || 1;
  return {
    words: total,
    speakers: [...words].map(([s, w]) => ({ name: names[s] ?? `Speaker ${s + 1}`, words: w, share: Math.round((w / total) * 100) })).sort((a, b) => b.words - a.words),
    decisions, questions,
    actionItems: findActionItems(utterances, names, now).map((a) => ({ owner: a.owner, text: a.text, ...(a.due ? { due: new Date(a.due).toISOString().slice(0, 10) } : {}) })),
    topics: [...freq].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w),
  };
}

export function minutesMarkdown(title: string, m: Minutes): string {
  const list = (items: string[], none: string): string => (items.length ? items.map((i) => `- ${i}`).join('\n') : none);
  return `# ${title}\n\n## Who spoke\n${m.speakers.map((s) => `- ${s.name}: ${s.share}% (${s.words} words)`).join('\n')}\n\n## Decisions\n${list(m.decisions, 'None heard.')}\n\n## Action items\n${m.actionItems.length ? m.actionItems.map((a) => `- [ ] ${a.text} (${a.owner}${a.due ? `, by ${a.due}` : ''})`).join('\n') : 'None heard.'}\n\n## Open questions\n${list(m.questions, 'None heard.')}\n\n## Topics\n${m.topics.join(', ') || 'None stood out.'}\n`;
}
