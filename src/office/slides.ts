/**
 * A slide deck the AI builds and edits by code: each slide has a layout, a title, a subtitle and bullets. The deck is saved in the same
 * shape the presentation editor and the PPTX and PDF exporters already use, so a deck made here opens and exports there.
 */
import { cleanPresentationSlides, type PresentationSlide, type SlideLayout } from '../services/presentationTemplates';
import { slidesFromReply } from '../presentations/replySlides';

export interface Deck { name: string; slides: PresentationSlide[] }
const LAYOUTS: SlideLayout[] = ['title', 'bullets', 'closing', 'section', 'twoColumn', 'quote', 'stat', 'agenda'];

const isLayout = (v: unknown): v is SlideLayout => typeof v === 'string' && (LAYOUTS as string[]).includes(v);

/** A deck from an outline written in markdown (the first # heading is the title, each ## heading a slide, list items its bullets). */
export const deckFromMarkdown = (markdown: string, title: string): Deck => slidesFromReply(markdown, title);

export interface SlideFields { layout?: unknown; title?: unknown; subtitle?: unknown; bullets?: unknown }

function slideFrom(fields: SlideFields, base?: PresentationSlide): PresentationSlide | { error: string } {
  if (fields.layout !== undefined && !isLayout(fields.layout)) return { error: `Unknown layout "${String(fields.layout)}". Use one of: ${LAYOUTS.join(', ')}.` };
  const bullets = fields.bullets === undefined ? base?.bullets ?? [] : (Array.isArray(fields.bullets) ? fields.bullets : String(fields.bullets).split('\n')).map(String);
  return { layout: fields.layout ?? base?.layout ?? 'bullets', title: String(fields.title ?? base?.title ?? ''), subtitle: String(fields.subtitle ?? base?.subtitle ?? ''), bullets };
}

const clean = (slides: PresentationSlide[]): PresentationSlide[] => cleanPresentationSlides(slides);

/** Adds a slide at a position (1 is first; by default at the end, before a closing slide). */
export function addSlide(deck: Deck, fields: SlideFields, position?: number): { deck: Deck } | { error: string } {
  const slide = slideFrom(fields);
  if ('error' in slide) return slide;
  if (deck.slides.length >= 40) return { error: 'A deck holds at most 40 slides.' };
  const last = deck.slides[deck.slides.length - 1];
  const at = position ? Math.min(Math.max(position - 1, 0), deck.slides.length) : last?.layout === 'closing' ? deck.slides.length - 1 : deck.slides.length;
  return { deck: { ...deck, slides: clean([...deck.slides.slice(0, at), slide, ...deck.slides.slice(at)]) } };
}

/** Changes the fields given for a slide (1 is first); the rest stay as they were. */
export function editSlide(deck: Deck, position: number, fields: SlideFields): { deck: Deck } | { error: string } {
  const old = deck.slides[position - 1];
  if (!old) return { error: `There is no slide ${position}. The deck has ${deck.slides.length}.` };
  const slide = slideFrom(fields, old);
  if ('error' in slide) return slide;
  return { deck: { ...deck, slides: clean(deck.slides.map((s, i) => (i === position - 1 ? slide : s))) } };
}

export function removeSlide(deck: Deck, position: number): { deck: Deck } | { error: string } {
  if (!deck.slides[position - 1]) return { error: `There is no slide ${position}. The deck has ${deck.slides.length}.` };
  if (deck.slides.length === 1) return { error: 'A deck needs at least one slide.' };
  return { deck: { ...deck, slides: deck.slides.filter((_s, i) => i !== position - 1) } };
}

/** The deck as an outline in markdown, which is also what the AI reads to see what is there. */
export function deckToMarkdown(deck: Deck): string {
  return deck.slides.map((s, i) => `## ${i + 1}. ${s.title || '(no title)'} [${s.layout}]${s.subtitle ? `\n${s.subtitle}` : ''}${s.bullets.map((b) => `\n- ${b}`).join('')}`).join('\n\n');
}
