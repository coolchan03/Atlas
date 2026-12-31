/**
 * From a plain question to a tested answer: choose what to measure, fetch it from public data, join it by date and run
 * the lab's time-ordered test. A loaded model picks the search words when there is one; otherwise the question is split.
 */
import { withScreenAwake } from '../atlasTools/runtimePower';
import { correlation } from './math';
import { useHypothesisStore } from './store';
import { DEFAULT_PLACE, fetchColumn, joinColumns, searchPublicData, type DataColumn, type DataHit } from './webData';
import { localDay } from '../utils/localDay';

export interface QuestionPlan { searches: string[]; place: string }
export interface AutoTestResult { summary: string; runId?: string }
export type AskModel = (system: string, user: string) => Promise<string>;

const LINK = /\b(?:affects?|predicts?|causes?|relates? to|related to|correlat\w+ with|increases?|reduces?|lowers?|raises?|leads? to|influences?|impacts?|drives?|versus|vs\.?)\b/i;
const FILLER = /^(?:does|do|is|are|will|can|has|have|did|whether|if|how|the|a|an|higher|lower|more|less|rising|falling)\s+/i;

const tidy = (text: string): string => {
  let out = text.replace(/[?.!]+\s*$/, '').trim();
  while (FILLER.test(out)) out = out.replace(FILLER, '').trim();
  return out;
};

/** The search words and the place in a question, without a model. */
export function planFromText(question: string): QuestionPlan {
  const placeMatch = question.match(/\bin (?:the )?([A-Z][A-Za-z]+(?: [A-Z][A-Za-z]+)*)\s*[?.!]?\s*$/);
  const body = placeMatch ? question.slice(0, placeMatch.index) : question;
  const searches = body.split(LINK).map(tidy).filter((part) => part.length > 2).slice(0, 3);
  return { searches: searches.length ? searches : [tidy(question)], place: placeMatch?.[1] ?? DEFAULT_PLACE };
}

async function planQuestion(question: string, ask?: AskModel): Promise<QuestionPlan> {
  const fallback = planFromText(question);
  if (!ask) return fallback;
  try {
    const reply = await ask(
      'Pick public statistics that answer the question. Reply with JSON only: {"searches":["what to measure as the cause","what to measure as the result"],"place":"country name or World"}. Each search is two to five plain words.',
      question,
    );
    const parsed = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1));
    const searches = (Array.isArray(parsed.searches) ? parsed.searches : []).map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 3);
    return searches.length ? { searches, place: String(parsed.place || fallback.place) } : fallback;
  } catch {
    return fallback;
  }
}

/** The first result for the words that has numbers for the place and is not already used. */
async function firstColumn(words: string, place: string, used: Set<string>): Promise<{ hit: DataHit; column: DataColumn } | null> {
  for (const hit of (await searchPublicData(words)).filter((h) => !used.has(h.slug)).slice(0, 4)) {
    try {
      return { hit, column: await fetchColumn(hit, place) };
    } catch { /* this chart has nothing for the place: try the next one */ }
  }
  return null;
}

const NO_SHARED_DATES = 'These data sets share no dates, so they cannot be tested together.';

function joinedImport(columns: DataColumn[], place: string) {
  const joined = joinColumns(columns);
  const source = { source: `Our World in Data, ${place}: ${columns.map((c) => c.title).join('; ')}`, asOf: localDay(), revision: '' };
  return { rows: joined.rows, input: { text: joined.csv, source } };
}

/** Loads joined columns into the lab and records where they came from. */
export function loadColumns(columns: DataColumn[], place: string): { ok: boolean; error?: string; rows: number } {
  const { rows, input } = joinedImport(columns, place);
  if (!rows) return { ok: false, rows: 0, error: NO_SHARED_DATES };
  return { ...useHypothesisStore.getState().importDataset(input), rows };
}

const labHasWork = (): boolean => {
  const { dataset, protocol, draft } = useHypothesisStore.getState();
  return !!(dataset || protocol || draft.title.trim() || draft.hypothesis.trim());
};

/** Loads the columns into the lab and runs the test. With `aside`, the lab's own data and draft are not touched. */
function testColumns(columns: DataColumn[], about: { place: string; question: string }, aside: boolean): { rows: number; error?: string; runId?: string } {
  const { place, question } = about;
  const lab = useHypothesisStore.getState();
  if (!aside) {
    const loaded = loadColumns(columns, place);
    if (!loaded.ok) throw new Error(loaded.error);
    const run = lab.runExploratory(question);
    return { rows: loaded.rows, error: run.error, runId: run.runId };
  }
  const { rows, input } = joinedImport(columns, place);
  if (!rows) throw new Error(NO_SHARED_DATES);
  const run = lab.runAside(input, question);
  return { rows, error: run.error, runId: run.runId };
}

function relationLine(columns: DataColumn[]): string {
  if (columns.length < 2) return '';
  const first = columns[0];
  const last = columns[columns.length - 1];
  const dates = Object.keys(first.values).filter((d) => d in last.values);
  if (dates.length < 3) return '';
  const r = correlation(dates.map((d) => first.values[d]), dates.map((d) => last.values[d]));
  if (!Number.isFinite(r)) return '';
  const size = Math.abs(r) >= 0.7 ? 'strong' : Math.abs(r) >= 0.4 ? 'moderate' : 'weak';
  return `Correlation between "${first.title}" and "${last.title}": ${r.toFixed(2)} (${size}). Two series that both trend over time can correlate without one causing the other.`;
}

/** `keepLab` is for a test asked for from outside the lab: it must not replace what the person has in there. */
type AutoTestOptions = { ask?: AskModel; onStep?: (text: string) => void; keepLab?: boolean };

export const runAutoTest = (question: string, options: AutoTestOptions = {}): Promise<AutoTestResult> =>
  withScreenAwake('hypothesis', () => autoTest(question, options));

async function autoTest(question: string, options: AutoTestOptions): Promise<AutoTestResult> {
  const step = options.onStep ?? (() => undefined);
  if (!question.trim()) throw new Error('Write the question you want tested.');
  step('Choosing what to measure');
  const plan = await planQuestion(question, options.ask);
  const columns: DataColumn[] = [];
  const used = new Set<string>();
  for (const words of plan.searches) {
    step(`Looking for data on ${words}`);
    const found = await firstColumn(words, plan.place, used);
    if (!found) continue;
    used.add(found.hit.slug);
    columns.push(found.column);
  }
  if (!columns.length) throw new Error(`No public data was found for ${plan.searches.join(' and ')} in ${plan.place}. Try other words, or load your own file.`);
  step('Running the test');
  const aside = !!options.keepLab && labHasWork();
  const run = testColumns(columns, { place: plan.place, question }, aside);
  const found = `Loaded ${run.rows} dated rows for ${plan.place}: ${columns.map((c) => c.title).join(' and ')}.`;
  const lines = [found, relationLine(columns)];
  if (!run.runId) lines.push(`The test did not run: ${run.error}`);
  else {
    const saved = useHypothesisStore.getState().runs.find((r) => r.id === run.runId);
    if (saved) lines.push(saved.result.report);
    if (aside) lines.push('The data and protocol you already had in the lab were left as they are. This run is saved there under Report.');
  }
  return { summary: lines.filter(Boolean).join('\n\n'), runId: run.runId };
}
