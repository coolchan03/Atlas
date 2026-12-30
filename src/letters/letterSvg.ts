/**
 * A letter drawn as SVG: a paper (one of our own designs, or the person's picture) with the words in a box they place.
 * The preview and the saved file are the same drawing. Pure.
 */
export interface Layout { /** Percent of the page. */ x: number; y: number; width: number; size: number; align: 'left' | 'center'; ink?: string }

import { STICKERS, type Paper } from '../design/letterArt';

export { INKS, PAPERS, STICKERS, paperById, type Paper } from '../design/letterArt';
export const PAGE = { width: 800, height: 1000 };
export const DEFAULT_LAYOUT: Layout = { x: 12, y: 18, width: 76, size: 30, align: 'left' };

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Breaks text to fit a width, keeping the person's own line breaks. Widths are estimated from the type size. */
export function wrap(text: string, width: number, size: number): string[] {
  const max = Math.max(4, Math.floor(width / (size * 0.52)));
  return text.split('\n').flatMap((line) => {
    const out: string[] = [];
    let current = '';
    for (const word of line.split(/\s+/).filter(Boolean)) {
      for (let part = word; part; part = part.slice(max)) {
        const piece = part.slice(0, max);
        if (current && current.length + piece.length + 1 > max) { out.push(current); current = piece; } else current = current ? `${current} ${piece}` : piece;
      }
    }
    out.push(current);
    return out;
  });
}

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export const clampLayout = (l: Layout): Layout => {
  const width = clamp(l.width, 20, 100);
  return { ...l, width, x: clamp(l.x, 0, 100 - width), y: clamp(l.y, 0, 90), size: clamp(l.size, 14, 72) };
};

export function letterSvg(input: { text: string; paper: Paper; layout: Layout; picture?: string; stickers?: string[] }): { xml: string; cut: boolean } {
  const layout = clampLayout(input.layout);
  const left = (PAGE.width * layout.x) / 100;
  const top = (PAGE.height * layout.y) / 100;
  const boxWidth = (PAGE.width * layout.width) / 100;
  const step = layout.size * 1.45;
  const lines = wrap(input.text, boxWidth, layout.size);
  const room = Math.max(1, Math.floor((PAGE.height - top - 20) / step));
  const anchor = layout.align === 'center' ? 'middle' : 'start';
  const at = layout.align === 'center' ? left + boxWidth / 2 : left;
  const back = input.picture
    ? `<image href="${escape(input.picture)}" x="0" y="0" width="${PAGE.width}" height="${PAGE.height}" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect width="${PAGE.width}" height="${PAGE.height}" fill="${input.paper.fill}"/>${input.paper.art}`;
  const words = lines.slice(0, room).map((line, i) => `<text x="${at}" y="${top + layout.size + i * step}" font-size="${layout.size}" font-family="serif" fill="${layout.ink ?? input.paper.ink}" text-anchor="${anchor}">${escape(line)}</text>`).join('');
  return { xml: `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE.width}" height="${PAGE.height}" viewBox="0 0 ${PAGE.width} ${PAGE.height}">${back}${STICKERS.filter((s) => input.stickers?.includes(s.id)).map((s) => s.art).join('')}${words}</svg>`, cut: lines.length > room };
}
