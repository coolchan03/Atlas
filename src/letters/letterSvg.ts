/**
 * A letter drawn as SVG: a paper (one of our own designs, or the person's picture) with the words in a box they place.
 * The preview and the saved file are the same drawing. Pure.
 */
export interface Paper { id: string; name: string; fill: string; ink: string; art: string }
export interface Layout { /** Percent of the page. */ x: number; y: number; width: number; size: number; align: 'left' | 'center'; ink?: string }

export const PAGE = { width: 800, height: 1000 };
export const DEFAULT_LAYOUT: Layout = { x: 12, y: 18, width: 76, size: 30, align: 'left' };

const dots = (color: string) => Array.from({ length: 9 }, (_, i) => `<circle cx="${60 + i * 85}" cy="${i % 2 ? 48 : 70}" r="${i % 3 ? 10 : 16}" fill="${color}"/>`).join('');
const leaf = ([x, y, turn]: number[], color: string) => `<path d="M0 0 C 30 -40 90 -40 120 0 C 90 40 30 40 0 0 Z M0 0 L120 0" transform="translate(${x} ${y}) rotate(${turn})" fill="${color}" stroke="${color}"/>`;
const star = ([x, y, r]: number[], color: string) => `<path d="M0 ${-r} L${r * 0.3} ${-r * 0.3} L${r} 0 L${r * 0.3} ${r * 0.3} L0 ${r} L${-r * 0.3} ${r * 0.3} L${-r} 0 L${-r * 0.3} ${-r * 0.3} Z" transform="translate(${x} ${y})" fill="${color}"/>`;
const wave = (y: number, color: string) => `<path d="M0 ${y} Q 100 ${y - 40} 200 ${y} T 400 ${y} T 600 ${y} T 800 ${y} V1000 H0 Z" fill="${color}"/>`;

/** Original designs. */
export const PAPERS: Paper[] = [
  { id: 'meadow', name: 'Meadow', fill: '#F4F8E8', ink: '#2F4A2C', art: `${leaf([40, 930, -30], '#9BC07A')}${leaf([110, 965, -10], '#7DAA63')}${leaf([690, 80, 150], '#9BC07A')}${dots('#F2C14E')}` },
  { id: 'tide', name: 'Tide', fill: '#EAF6FB', ink: '#14425C', art: `${wave(880, '#BFE3F0')}${wave(930, '#8FCBE3')}${star([720, 90, 22], '#F4A259')}` },
  { id: 'night', name: 'Night sky', fill: '#1F2A4A', ink: '#F5F3E7', art: [[90, 80, 18], [200, 40, 9], [660, 60, 12], [730, 150, 20], [60, 900, 10], [700, 930, 16]].map((at) => star(at, '#F6E27F')).join('') },
  { id: 'peach', name: 'Peach', fill: '#FFF1E6', ink: '#6B3A2A', art: `<circle cx="720" cy="90" r="55" fill="#FFB38A"/>${leaf([712, 40, -40], '#7DAA63')}<rect x="20" y="20" width="760" height="960" rx="28" fill="none" stroke="#FFB38A" stroke-width="6" stroke-dasharray="14 14"/>` },
  { id: 'ruled', name: 'Ruled', fill: '#FFFDF5', ink: '#20304A', art: `${Array.from({ length: 18 }, (_, i) => `<line x1="40" x2="760" y1="${170 + i * 44}" y2="${170 + i * 44}" stroke="#C9D8EA" stroke-width="2"/>`).join('')}<line x1="80" x2="80" y1="40" y2="960" stroke="#E9A0A0" stroke-width="3"/>` },
  { id: 'plain', name: 'Plain', fill: '#FFFFFF', ink: '#111111', art: '' },
];
export const paperById = (id: string): Paper => PAPERS.find((p) => p.id === id) ?? PAPERS[0];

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

export function letterSvg(input: { text: string; paper: Paper; layout: Layout; picture?: string }): { xml: string; cut: boolean } {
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
  return { xml: `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE.width}" height="${PAGE.height}" viewBox="0 0 ${PAGE.width} ${PAGE.height}">${back}${words}</svg>`, cut: lines.length > room };
}
