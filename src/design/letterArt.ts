/** Stationery for letters: our own drawings, and the inks. These colours are the artwork, not the app's look. */
export interface Paper { id: string; name: string; fill: string; ink: string; art: string }

export const INKS = ['#111111', '#2F4A2C', '#14425C', '#7A1F3D', '#FFFFFF'];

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
