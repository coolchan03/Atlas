/** Stationery for letters: our own drawings, and the inks. These colours are the artwork, not the app's look. */
export interface Paper { id: string; name: string; fill: string; ink: string; art: string }

export const INKS = ['#111111', '#2F4A2C', '#14425C', '#7A1F3D', '#FFFFFF'];

const dots = (color: string) => Array.from({ length: 9 }, (_, i) => `<circle cx="${60 + i * 85}" cy="${i % 2 ? 48 : 70}" r="${i % 3 ? 10 : 16}" fill="${color}"/>`).join('');
const leaf = ([x, y, turn]: number[], color: string) => `<path d="M0 0 C 30 -40 90 -40 120 0 C 90 40 30 40 0 0 Z M0 0 L120 0" transform="translate(${x} ${y}) rotate(${turn})" fill="${color}" stroke="${color}"/>`;
const star = ([x, y, r]: number[], color: string) => `<path d="M0 ${-r} L${r * 0.3} ${-r * 0.3} L${r} 0 L${r * 0.3} ${r * 0.3} L0 ${r} L${-r * 0.3} ${r * 0.3} L${-r} 0 L${-r * 0.3} ${-r * 0.3} Z" transform="translate(${x} ${y})" fill="${color}"/>`;
const wave = (y: number, color: string) => `<path d="M0 ${y} Q 100 ${y - 40} 200 ${y} T 400 ${y} T 600 ${y} T 800 ${y} V1000 H0 Z" fill="${color}"/>`;

const flower = ([x, y, r]: number[], petal: string, middle: string) => `${Array.from({ length: 10 }, (_, i) => `<ellipse cx="${x}" cy="${y - r * 0.75}" rx="${r * 0.22}" ry="${r * 0.45}" fill="${petal}" transform="rotate(${i * 36} ${x} ${y})"/>`).join('')}<circle cx="${x}" cy="${y}" r="${r * 0.42}" fill="${middle}"/>`;
const heart = ([x, y, r]: number[], color: string) => `<path d="M${x} ${y + r} C ${x - r * 1.8} ${y - r * 0.2} ${x - r * 0.7} ${y - r * 1.4} ${x} ${y - r * 0.4} C ${x + r * 0.7} ${y - r * 1.4} ${x + r * 1.8} ${y - r * 0.2} ${x} ${y + r} Z" fill="${color}"/>`;

/** Stickers for a letter; each has its own corner, so they never cover one another. */
export const STICKERS: Array<{ id: string; name: string; art: string }> = [
  { id: 'flower', name: 'Flower', art: flower([80, 80, 46], '#F28AB2', '#F2C14E') },
  { id: 'star', name: 'Star', art: star([724, 76, 44], '#F2C14E') },
  { id: 'heart', name: 'Heart', art: heart([80, 916, 40], '#E45B72') },
  { id: 'leaf', name: 'Leaf', art: `${leaf([650, 930, -25], '#7DAA63')}${leaf([690, 955, -55], '#9BC07A')}` },
];

/** Original designs. */
export const PAPERS: Paper[] = [
  { id: 'meadow', name: 'Meadow', fill: '#F4F8E8', ink: '#2F4A2C', art: `${leaf([40, 930, -30], '#9BC07A')}${leaf([110, 965, -10], '#7DAA63')}${leaf([690, 80, 150], '#9BC07A')}${dots('#F2C14E')}` },
  { id: 'tide', name: 'Tide', fill: '#EAF6FB', ink: '#14425C', art: `${wave(880, '#BFE3F0')}${wave(930, '#8FCBE3')}${star([720, 90, 22], '#F4A259')}` },
  { id: 'night', name: 'Night sky', fill: '#1F2A4A', ink: '#F5F3E7', art: [[90, 80, 18], [200, 40, 9], [660, 60, 12], [730, 150, 20], [60, 900, 10], [700, 930, 16]].map((at) => star(at, '#F6E27F')).join('') },
  { id: 'peach', name: 'Peach', fill: '#FFF1E6', ink: '#6B3A2A', art: `<circle cx="720" cy="90" r="55" fill="#FFB38A"/>${leaf([712, 40, -40], '#7DAA63')}<rect x="20" y="20" width="760" height="960" rx="28" fill="none" stroke="#FFB38A" stroke-width="6" stroke-dasharray="14 14"/>` },
  { id: 'ruled', name: 'Ruled', fill: '#FFFDF5', ink: '#20304A', art: `${Array.from({ length: 18 }, (_, i) => `<line x1="40" x2="760" y1="${170 + i * 44}" y2="${170 + i * 44}" stroke="#C9D8EA" stroke-width="2"/>`).join('')}<line x1="80" x2="80" y1="40" y2="960" stroke="#E9A0A0" stroke-width="3"/>` },
  { id: 'confetti', name: 'Confetti', fill: '#FFFDF8', ink: '#3A2F5B', art: ([[70, 60, '#F4A259'], [180, 30, '#8FCBE3'], [330, 70, '#F2C14E'], [520, 40, '#9BC07A'], [700, 65, '#E9A0A0'], [90, 940, '#8FCBE3'], [260, 965, '#E9A0A0'], [460, 930, '#F4A259'], [640, 960, '#F2C14E'], [750, 910, '#9BC07A']] as const).map(([x, y, c], i) => `<rect x="${x}" y="${y}" width="16" height="7" rx="3" fill="${c}" transform="rotate(${(i * 47) % 180} ${x} ${y})"/>`).join('') },
  { id: 'sunflower', name: 'Sunflower', fill: '#FFF9E3', ink: '#5A3E12', art: `${flower([700, 110, 62], '#F2C14E', '#7A4E1D')}${flower([90, 920, 44], '#F2C14E', '#7A4E1D')}${leaf([120, 955, -15], '#7DAA63')}` },
  { id: 'forest', name: 'Forest', fill: '#EEF4EC', ink: '#1F3B2A', art: [60, 150, 250, 560, 660, 740].map((x, i) => `<path d="M${x} ${860 + (i % 3) * 20} l 45 100 h -90 Z" fill="${i % 2 ? '#6F9C6A' : '#8DB883'}"/>`).join('') },
  { id: 'berry', name: 'Berry', fill: '#FCEFF4', ink: '#6E1F45', art: [[80, 70], [130, 100], [60, 120], [720, 900], [670, 935], [735, 950]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="26" fill="#C9557F"/><circle cx="${x - 8}" cy="${y - 8}" r="6" fill="#F3C3D5"/>`).join('') },
  { id: 'grid', name: 'Grid', fill: '#FBFCFD', ink: '#1C2733', art: `${Array.from({ length: 19 }, (_, i) => `<line x1="${(i + 1) * 40}" x2="${(i + 1) * 40}" y1="0" y2="1000" stroke="#DDE6EE"/>`).join('')}${Array.from({ length: 24 }, (_, i) => `<line x1="0" x2="800" y1="${(i + 1) * 40}" y2="${(i + 1) * 40}" stroke="#DDE6EE"/>`).join('')}` },
  { id: 'plain', name: 'Plain', fill: '#FFFFFF', ink: '#111111', art: '' },
];
export const paperById = (id: string): Paper => PAPERS.find((p) => p.id === id) ?? PAPERS[0];
