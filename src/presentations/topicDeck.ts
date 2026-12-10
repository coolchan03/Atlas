/**
 * Turns one topic (a title and its ordered points, each with an optional source such as "p. 12") into a deck: a title slide, one
 * slide per point, a summary, and review questions. No AI and no network. The result opens in the existing presentation editor
 * (the Presentations route), the same way a chat reply does. Points past MAX_POINTS are left out, so the deck stays editable.
 */
import type { PresentationSlide } from '../services/presentationTemplates';

export interface TopicPoint { text: string; /** Where the point is found, e.g. "p. 12" or "Ch. 3". */ source?: string }
export interface TopicInput { title: string; points: TopicPoint[] }
export interface TopicDeck { name: string; slides: PresentationSlide[] }

export const MAX_POINTS = 24;
const CHUNK = 6;
const clip = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);

function chunked(title: string, items: string[]): PresentationSlide[] {
  const out: PresentationSlide[] = [];
  for (let i = 0; i < items.length; i += CHUNK) {
    out.push({ layout: 'bullets', title, subtitle: i ? 'continued' : '', bullets: items.slice(i, i + CHUNK) });
  }
  return out;
}

export function topicDeck(topic: TopicInput): TopicDeck {
  const title = clip(topic.title, 140) || 'Topic';
  const points = topic.points
    .map((p) => ({ text: clip(p.text, 260), source: clip(p.source ?? '', 60) }))
    .filter((p) => p.text)
    .slice(0, MAX_POINTS);
  const slides: PresentationSlide[] = [{ layout: 'title', title, subtitle: points.length ? `${points.length} point${points.length === 1 ? '' : 's'}` : '', bullets: [] }];
  if (!points.length) return { name: title.slice(0, 70), slides };
  points.forEach((p, i) => slides.push({
    layout: 'bullets', title, subtitle: [`Point ${i + 1} of ${points.length}`, p.source].filter(Boolean).join(' · '), bullets: [p.text],
  }));
  slides.push(...chunked('Summary', points.map((p) => p.text)));
  slides.push(...chunked('Review questions', points.map((p) => `Explain: ${p.text}`)));
  return { name: title.slice(0, 70), slides };
}
