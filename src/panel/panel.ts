/**
 * An expert panel: a set of experts chosen to fit the question, each asked the same question from their own angle, with their positions
 * recorded one at a time (so a small model plays one expert per step instead of juggling five voices at once). Code then measures how
 * much they agree, lists who disagrees and why, and keeps the minority view visible instead of averaging it away. Nobody is "judged":
 * the panel result is a map of agreement for the person to weigh.
 */
export interface Expert { id: string; name: string; angle: string; topics: string[] }
export type Stance = 'for' | 'against' | 'mixed';
export interface Position { expert: string; stance: Stance; summary: string; confidence: number; concerns: string[] }
export interface Panel { question: string; experts: Expert[]; positions: Position[] }

export const CATALOG: Expert[] = [
  { id: 'finance', name: 'Financial analyst', angle: 'cost, return, cash flow, risk of losing money', topics: ['money', 'cost', 'price', 'budget', 'invest', 'loan', 'salary', 'profit', 'business', 'tax', 'buy', 'afford'] },
  { id: 'legal', name: 'Lawyer', angle: 'legal duties, contracts, liability, what could be disputed', topics: ['law', 'legal', 'contract', 'lease', 'sue', 'rights', 'liability', 'court', 'license', 'agreement', 'privacy'] },
  { id: 'medical', name: 'Physician', angle: 'health effects, evidence, safety, when to see a professional', topics: ['health', 'doctor', 'medicine', 'symptom', 'diet', 'sleep', 'exercise', 'pain', 'drug', 'injury', 'mental'] },
  { id: 'engineer', name: 'Engineer', angle: 'how it works, what can fail, tolerances and trade-offs', topics: ['build', 'system', 'software', 'code', 'design', 'device', 'network', 'security', 'repair', 'install', 'performance'] },
  { id: 'teacher', name: 'Teacher', angle: 'how a beginner learns it, what is confusing, what to practise', topics: ['learn', 'study', 'teach', 'exam', 'skill', 'course', 'school', 'practice', 'understand', 'explain'] },
  { id: 'ethicist', name: 'Ethicist', angle: 'who is affected, fairness, honesty, long-term consequences', topics: ['should', 'fair', 'ethic', 'moral', 'honest', 'right', 'wrong', 'policy', 'society', 'harm'] },
  { id: 'psychologist', name: 'Psychologist', angle: 'motivation, habits, emotions and how people actually behave', topics: ['feel', 'habit', 'stress', 'relationship', 'motivation', 'team', 'conflict', 'decision', 'anxiety', 'career'] },
  { id: 'skeptic', name: 'Skeptic', angle: 'what is assumed, what evidence is missing, how this could be wrong', topics: [] },
];

const words = (t: string): string[] => t.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);

/** Experts for a question: those whose topics match, best first, always with the skeptic; 3 to 5 in all. Named experts (by id) are used as given. */
export function chooseExperts(question: string, named: string[] = [], size = 4): Expert[] {
  const picked = named.map((n) => CATALOG.find((e) => e.id === n.toLowerCase() || e.name.toLowerCase() === n.toLowerCase())).filter((e): e is Expert => !!e);
  const w = new Set(words(question));
  const ranked = CATALOG.filter((e) => e.id !== 'skeptic' && !picked.includes(e)).map((e) => ({ e, s: e.topics.filter((t) => [...w].some((x) => x.startsWith(t))).length })).sort((a, b) => b.s - a.s);
  const chosen = [...picked, ...ranked.filter((r) => r.s > 0).map((r) => r.e)];
  const fill = ranked.filter((r) => !chosen.includes(r.e)).map((r) => r.e);
  const out = [...chosen, ...fill].slice(0, Math.max(2, Math.min(size, 5)) - 1);
  return [...out.filter((e) => e.id !== 'skeptic'), CATALOG.find((e) => e.id === 'skeptic')!];
}

export function record(panel: Panel, p: Omit<Position, 'concerns'> & { concerns?: string[] }): { panel: Panel } | { error: string } {
  const expert = panel.experts.find((e) => e.id === p.expert.toLowerCase() || e.name.toLowerCase() === p.expert.toLowerCase());
  if (!expert) return { error: `${p.expert} is not on this panel. The experts are: ${panel.experts.map((e) => e.id).join(', ')}.` };
  if (!['for', 'against', 'mixed'].includes(p.stance)) return { error: 'stance must be for, against or mixed.' };
  if (!p.summary.trim()) return { error: 'Give the expert\'s position in a sentence or two.' };
  const confidence = Math.min(5, Math.max(1, Math.round(Number(p.confidence) || 3)));
  const position: Position = { expert: expert.id, stance: p.stance, summary: p.summary.trim().slice(0, 600), confidence, concerns: (p.concerns ?? []).map((c) => c.trim().slice(0, 200)).filter(Boolean).slice(0, 5) };
  return { panel: { ...panel, positions: [...panel.positions.filter((x) => x.expert !== expert.id), position] } };
}

export interface Outcome { heard: number; waiting: string[]; agreement: number; majority: Stance | 'split' | 'none'; dissent: Array<{ expert: string; stance: Stance; summary: string }>; sharedConcerns: string[]; confidence: number }

/** How much the experts agree (0 to 1, the share on the most common stance, weighted by confidence), who differs, and concerns raised by more than one. */
export function outcome(panel: Panel): Outcome {
  const heard = panel.positions;
  const waiting = panel.experts.filter((e) => !heard.some((p) => p.expert === e.id)).map((e) => e.id);
  if (!heard.length) return { heard: 0, waiting, agreement: 0, majority: 'none', dissent: [], sharedConcerns: [], confidence: 0 };
  const weight: Record<Stance, number> = { for: 0, against: 0, mixed: 0 };
  for (const p of heard) weight[p.stance] += p.confidence;
  const total = weight.for + weight.against + weight.mixed;
  const [top, topWeight] = (Object.entries(weight) as Array<[Stance, number]>).sort((a, b) => b[1] - a[1])[0];
  const tie = Object.values(weight).filter((w) => w === topWeight).length > 1;
  const counts = new Map<string, { text: string; n: number }>();
  for (const p of heard) for (const c of new Set(p.concerns.map((x) => x.toLowerCase()))) counts.set(c, { text: c, n: (counts.get(c)?.n ?? 0) + 1 });
  return {
    heard: heard.length, waiting, agreement: Math.round((topWeight / total) * 100) / 100, majority: tie ? 'split' : top,
    dissent: heard.filter((p) => !tie && p.stance !== top).map((p) => ({ expert: p.expert, stance: p.stance, summary: p.summary })),
    sharedConcerns: [...counts.values()].filter((c) => c.n > 1).map((c) => c.text),
    confidence: Math.round((heard.reduce((s, p) => s + p.confidence, 0) / heard.length) * 10) / 10,
  };
}
