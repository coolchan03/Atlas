/** The AI's expert panel tools: convene a panel for a question, record each expert's position one at a time, and read how much they agree. */
import { useArtifacts, type Artifact } from '../artifacts/store';
import type { ToolSpec } from '../aitools/types';
import { chooseExperts, outcome, record, type Panel } from './panel';

const find = (id: unknown): { art: Artifact; panel: Panel } => {
  const art = useArtifacts.getState().get(String(id ?? ''));
  if (!art || art.kind !== 'other' || !art.title.startsWith('Panel: ')) throw new Error(`There is no panel with the id "${String(id)}".`);
  return { art, panel: JSON.parse(art.data) as Panel };
};

export const PANEL_TOOLS: ToolSpec[] = [
  { name: 'panel_convene', description: 'Convene an expert panel for a question: it picks 3 to 5 experts who fit (always including a skeptic) and tells you each one\'s angle. Then answer as ONE expert at a time and record it with panel_record, so each voice stays distinct.', tags: ['expert panel', 'experts', 'multiple perspectives', 'second opinion', 'devil\'s advocate', 'panel', 'advisors', 'different viewpoints', 'consult'],
    input: { question: { type: 'string', description: 'The question or decision', required: true, maxLength: 400 }, experts: { type: 'array', description: 'Experts you want (finance, legal, medical, engineer, teacher, ethicist, psychologist, skeptic)', items: { type: 'string' } }, size: { type: 'integer', description: 'How many experts, 3 to 5', min: 3, max: 5 } },
    output: 'The panel id and each expert with the angle they take.', permissions: ['compute'],
    run: (a) => {
      const experts = chooseExperts(a.question, a.experts ?? [], a.size ?? 4);
      const panel: Panel = { question: a.question.trim(), experts, positions: [] };
      const art = useArtifacts.getState().create({ kind: 'other', title: `Panel: ${panel.question.slice(0, 60)}`, data: JSON.stringify(panel) });
      return { id: art.id, experts: experts.map((e) => ({ id: e.id, name: e.name, angle: e.angle })), next: 'For each expert, answer the question from that angle only, then call panel_record.' };
    } },
  { name: 'panel_record', description: 'Record one expert\'s position: for, against or mixed, a sentence or two, how confident they are (1 to 5) and the concerns they raise.', tags: ['expert panel', 'record position', 'panel'],
    input: { id: { type: 'string', description: 'The panel id', required: true }, expert: { type: 'string', description: 'The expert id', required: true }, stance: { type: 'string', description: 'for, against or mixed', required: true, enum: ['for', 'against', 'mixed'] }, summary: { type: 'string', description: 'Their position', required: true, maxLength: 600 }, confidence: { type: 'integer', description: '1 (unsure) to 5 (sure)', min: 1, max: 5 }, concerns: { type: 'array', description: 'Concerns raised', items: { type: 'string' } } },
    output: 'Which experts still need to be heard.', permissions: ['compute'],
    run: (a) => {
      const { art, panel } = find(a.id);
      const r = record(panel, { expert: a.expert, stance: a.stance, summary: a.summary, confidence: a.confidence ?? 3, concerns: a.concerns });
      if ('error' in r) throw new Error(r.error);
      useArtifacts.getState().update(art.id, { data: JSON.stringify(r.panel), note: `heard ${a.expert}` });
      return { heard: r.panel.positions.length, waiting: outcome(r.panel).waiting };
    } },
  { name: 'panel_result', description: 'How much the panel agrees (0 to 1), the majority stance, who disagrees and why, concerns raised by more than one expert, and who has not been heard. Present the disagreement honestly rather than smoothing it over.', tags: ['expert panel', 'consensus', 'agreement', 'dissent', 'panel result', 'summary of opinions'],
    input: { id: { type: 'string', description: 'The panel id', required: true } }, output: 'Agreement, majority, dissent, shared concerns.', permissions: ['compute'],
    run: (a) => { const { panel } = find(a.id); return { question: panel.question, ...outcome(panel), positions: panel.positions }; } },
];
