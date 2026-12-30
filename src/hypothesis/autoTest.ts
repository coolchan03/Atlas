/**
 * From a plain question to a tested answer: choose what to measure, fetch it from public data, join it by date and run
 * the lab's time-ordered test. A loaded model picks the search words when there is one; otherwise the question is split.
 */
import { correlation } from './math';
import { useHypothesisStore } from './store';
import { DEFAULT_PLACE, fetchColumn, joinColumns, searchPublicData, type DataColumn, type DataHit } from './webData';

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

/** Loads joined columns into the lab and records where they came from. */
export function loadColumns(columns: DataColumn[], place: string): { ok: boolean; error?: string; rows: number } {
  const joined = joinColumns(columns);
  if (!joined.rows) return { ok: false, rows: 0, error: 'These data sets share no dates, so they cannot be tested together.' };
  const imported = useHypothesisStore.getState().importDataset({
    text: joined.csv,
    source: { source: `Our World in Data, ${place}: ${columns.map((c) => c.title).join('; ')}`, asOf: new Date().toISOString().slice(0, 10), revision: '' },
  });
  return { ...imported, rows: joined.rows };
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

export async function runAutoTest(question: string, options: { ask?: AskModel; onStep?: (text: string) => void } = {}): Promise<AutoTestResult> {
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
  step('Joining the data');
  const loaded = loadColumns(columns, plan.place);
  if (!loaded.ok) throw new Error(loaded.error);
  const found = `Loaded ${loaded.rows} dated rows for ${plan.place}: ${columns.map((c) => c.title).join(' and ')}.`;
  step('Running the test');
  const run = useHypothesisStore.getState().runExploratory(question);
  const lines = [found, relationLine(columns)];
  if (!run.ok) lines.push(`The data is loaded, but the test did not run: ${run.error}`);
  else {
    const saved = useHypothesisStore.getState().runs.find((r) => r.id === run.runId);
    if (saved) lines.push(saved.result.report);
  }
  return { summary: lines.filter(Boolean).join('\n\n'), runId: run.runId };
}
