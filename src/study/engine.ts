import { logIgnored } from '../utils/logIgnored';
/**
 * Atlas study mode (NotebookLM-style) for one project's documents. Everything is
 * generated on the phone with the loaded model, and every item points back to the
 * exact source passage it came from ([1], [2] ... tap to read the passage).
 */
import logger from '../utils/logger';
import { backgroundModelId, scheduleChatModelRestore, useBackgroundModelNow } from './backgroundModel';
import { automaticBackgroundEnabled, workloadForBackground } from './backgroundAutoRoute';
import { ragService } from '../services/rag';
import { askRemote } from './remoteAsk';
import { runBackgroundJob } from '../services/llmJobQueue';
import { reuseNote } from '../atlasTools/speedHooks';
import { COVERED_SHOWN, fitSources } from './fitSources';
import { activeModelSpeeds } from '../atlasTools/speed';
import { knowledgeSource } from '../services/rag/knowledgeSource';
import { callHook, HOOKS } from '../bootstrap/hookRegistry';
import { buildCrossword, buildWordSearch, LearningTerm, normalizeLearningWord } from './learningGames';
export * from './store';
import { formatOf, hostsFor, clampMinutes, podcastParts, MAX_PODCAST_MINUTES, type PodcastStyle } from './podcastFormats';
import { type Source, type StudyResult, type Card, type QuizItem, type PodcastLine, type Slide } from './store';

const SOURCE_CHARS = 700;
/** Characters of source text that fit the loaded model's context (about 3 chars per token, minus room for the answer). */
function budget(): number {
  try {
    const { llmService } = require('../services/llm');
    const ctx = Number(llmService.getPerformanceSettings?.()?.contextLength) || 2048;
    return Math.max(1500, Math.min(12000, (ctx - 900) * 3 - 1200));
  } catch { return 3000; }
}
export const trimSources = (src: Source[]): Source[] => {
  const max = budget(); let used = 0; const out: Source[] = [];
  for (const x of src) { if (used + x.text.length > max) break; used += x.text.length; out.push(x); }
  return out.map((x, i) => ({ ...x, n: i + 1 }));
};
/** Removes markdown decoration small models like to add around the requested format. */
const tidy = (t: string) => t.replace(/\*\*|__/g, '').replace(/^\s*(?:[-*•]|\d+[.)])\s+(?=(?:Q|A|ANSWER|WHY|SRC|TITLE|SAY|[A-D])\s*[:).])/gim, '');

/** Sources for a topic (search) or, with no topic, a spread across all documents. */
export async function gatherSources(projectId: string, topic: string, more: { share?: number; cache?: { all?: any[] } } = {}): Promise<Source[]> {
  const { share = 1, cache = {} } = more;
  let raw: { name: string; content: string; position: number }[] = [];
  if (topic.trim()) {
    const r: any = await ragService.searchProject(projectId, topic.trim());
    raw = (r?.chunks || []).slice(0, 8);
  }
  if (raw.length < 4) {
    // Read once per cache: a long episode asks for sources for every part.
    const all = (cache.all ??= knowledgeSource(projectId).getChunksByProject(projectId, 3000) as any[]);
    // Even spread: every document gets a share, evenly spaced through it.
    const byDoc = new Map<string, any[]>();
    all.forEach((c) => { if (!byDoc.has(c.name)) byDoc.set(c.name, []); byDoc.get(c.name)!.push(c); });
    const perDoc = Math.max(1, Math.floor(8 / Math.max(1, byDoc.size)));
    for (const list of byDoc.values()) {
      list.sort((a, b) => a.position - b.position);
      for (let i = 0; i < perDoc && i < list.length; i++) raw.push(list[Math.floor((i * list.length) / perDoc)]);
    }
  }
  const out: Source[] = [];
  let used = 0;
  const max = budget() * share;
  for (const c of raw) {
    const text = String(c.content).replace(/\s+/g, ' ').trim().slice(0, SOURCE_CHARS);
    if (!text || out.some((o) => o.text === text)) continue;
    if (used + text.length > max) break;
    out.push({ n: out.length + 1, doc: c.name, part: (c.position ?? 0) + 1, text });
    used += text.length;
  }
  return out;
}

export const sourceBlock = (s: Source[]) => s.map((x) => `[${x.n}] (${x.doc}, part ${x.part})\n${x.text}`).join('\n\n');
const refs = (t: string) => [...new Set([...t.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])))];

/** One grounded model call for study features (games use it too). */
/** `progress` hears when the local model starts on the prompt ('reading') and each time output arrives ('writing', with what came). */
export type AskProgress = (event: 'reading' | 'writing', content: string) => void;
export async function askModel(system: string, user: string, progress?: AskProgress): Promise<string> { return ask(system, user, { progress }); }
/** Holds the answer to a grammar and a length (short, strictly shaped answers from a small model); `label` is what the Task center says while it runs. */
export async function askShaped(system: string, user: string, shape: { label: string; maxTokens: number; grammar?: string; progress?: AskProgress }): Promise<string> { return ask(system, user, { label: shape.label, shape, progress: shape.progress }); }
interface AskOptions { progress?: AskProgress; label?: string; shape?: { grammar?: string; maxTokens: number } }

/**
 * With a LiteRT text model loaded, the llama engine has no model, so a background job would fail with "No model loaded". LiteRT's
 * one-shot session (the throwaway one its tool selector uses: no tools, no chat history, the answer at the end) answers instead.
 * It replaces the chat's native conversation, so it is used only when no chat reply is being written; a grammar-shaped answer still
 * needs the llama engine. Returns null whenever the usual route should be taken.
 */
async function liteRtOneShot(system: string, user: string, progress?: AskProgress): Promise<string | null> {
  try {
    const { llmService } = require('../services/llm');
    if (llmService.isModelLoaded?.()) return null;
    const { liteRTService } = require('../services/litert');
    if (!liteRTService.isModelLoaded()) return null;
    if (require('../services/generationService').generationService.getState().isGenerating) return null;
    return await (progress ? liteRTService.generateToolSelection(system, user, (token: string) => progress('writing', token)) : liteRTService.generateToolSelection(system, user));
  } catch (e) {
    logger.warn(`[AI] the LiteRT one-shot call failed: ${String((e as Error)?.message || e).slice(0, 160)}`);
    return null;
  }
}

async function ask(system: string, user: string, { progress, label = 'Writing a script or lesson', shape }: AskOptions = {}): Promise<string> {
  // A bigger model on a server, when one is chosen for chat, writes lessons and reports; otherwise the phone's model does.
  // A shaped answer (a grammar, a length) and private text are always written by the phone's own engine: a server cannot be held to a grammar.
  const remote = shape ? null : await (progress ? askRemote(system, user, (token) => progress('writing', token)) : askRemote(system, user));
  if (remote !== null) return remote.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const automatic = !shape && automaticBackgroundEnabled();
  // Explicitly shaped local calls (extraction, private accounting) must not be rerouted.
  const onBackground = !shape && (!!backgroundModelId() || automatic);
  if (!onBackground) try { await callHook(HOOKS.ensureTextModel, null); } catch (error) {
    // The usual load can fail while speech or image models hold the memory (a chat frees it first, which is why starting
    // a chat used to make this work). Free the memory and load the model once before giving up.
    try { await require('../atlasTools/models').forceLoadTextModel(); } catch { throw error; }
  }
  const { llmService } = require('../services/llm');
  return runBackgroundJob(async () => {
  // The chosen background model is loaded here, once any chat reply has finished (never while one is being written).
  if (onBackground) {
    try {
      const workload = automatic ? workloadForBackground(system.length + user.length, require('../stores/appStore').useAppStore.getState().settings.maxTokens) : undefined;
      if (!await useBackgroundModelNow(workload)) await callHook(HOOKS.ensureTextModel, null);
    } catch (e) {
      // The background model could not be loaded (memory held by speech or images, a load error): the usual route to a loaded model takes over.
      logger.warn(`[AI] the background model could not be loaded, using the chat model: ${String((e as Error)?.message || e)}`);
      try { await callHook(HOOKS.ensureTextModel, null); } catch (error) { try { await require('../atlasTools/models').forceLoadTextModel(); } catch { throw error; } }
    }
  }
  progress?.('reading', '');
  const asked = Date.now();
  const purpose = 'background inference';
  let out: string;
  try {
  const messages = [{ id: 's', role: 'system', content: system, timestamp: 0 }, { id: 'u', role: 'user', content: user, timestamp: 0 }];
  const lite = shape?.grammar ? null : await liteRtOneShot(system, user, progress);
  out = lite ?? (shape
    ? await llmService.generateWithMaxTokens(messages, shape.maxTokens, { grammar: shape.grammar, ...(progress ? { onToken: (token: string) => progress('writing', token) } : {}) })
    : await llmService.generateResponse(
      messages,
      { disableThinking: true, onStream: progress ? (t: { content?: string; reasoningContent?: string }) => progress('writing', `${t?.reasoningContent ?? ''}${t?.content ?? ''}`) : undefined },
    ));
  } catch (e) {
    logger.warn(`[AI] background call failed after ${((Date.now() - asked) / 1000).toFixed(1)} s (${purpose}): ${String((e as Error)?.message || e).slice(0, 200)}`);
    throw e;
  }
  // One line per background call: what it was for, how big the prompt was, how long it read, how much it wrote and how fast.
  try {
    const perf = llmService.getPerformanceStats();
    logger.log(`[AI] background call (${purpose}): prompt ${system.length + user.length} chars, first word after ${perf.lastTimeToFirstToken.toFixed(1)} s, ${perf.lastTokenCount} tokens at ${perf.lastDecodeTokensPerSecond.toFixed(1)} tok/s, ${((Date.now() - asked) / 1000).toFixed(1)} s in all, reply ${out.length} chars${reuseNote()}`);
  } catch (skippedError) { /* the line is a convenience */ logIgnored('engine.ts line 148')(skippedError); }
  return out.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  }, { label }).finally(() => { if (onBackground) scheduleChatModelRestore(); }); // also after a failure: the chat model comes back
}

const LINE_RE = /^\s*(?:[-*•]|\d+[.)])?\s*\**\s*(?:HOST|SPEAKER)?\s*([ABC])\**\s*[:\-–—]\s*\**\s*(.+)$/i;
export const GROUND = 'Use ONLY the numbered sources. After every fact put the source number in brackets like [2]. If the sources do not cover something, do not invent it.';

export function learningActivitiesEnabled(projectId: string): boolean {
  const project = require('../stores/projectStore').useProjectStore.getState().getProject(projectId);
  // On unless the user switched it off (older projects had no setting at all).
  return project?.allowLearningActivities !== false;
}

/** Filter small-model puzzle output against the original project source text. */
/**
 * Everyday words that occur in almost any passage. They pass the "occurs in the source" check
 * but say nothing about the study material, so they never become puzzle terms.
 */
const FILLER_TERMS = new Set(('ABOUT ABOVE AFTER AGAIN ALSO ALWAYS AMONG ANOTHER BECAUSE BEFORE BEING BELOW BETWEEN BOTH ' +
  'CERTAIN COULD DIFFERENT DURING EACH EVERY EXAMPLE EXAMPLES FIRST FOLLOWING GENERAL GOOD GREAT HOWEVER IMPORTANT ' +
  'INCLUDE INCLUDES INCLUDING INFORMATION LARGE LITTLE MANY MORE MOST MUCH MUST NEVER NUMBER OFTEN OTHER OTHERS PART ' +
  'PEOPLE PERSON PLACE POSSIBLE SECOND SEVERAL SHOULD SIMILAR SINCE SMALL SOME SOMETHING SPECIFIC STILL SUCH THAN THAT ' +
  'THEIR THEM THEN THERE THEREFORE THESE THEY THING THINGS THIS THOSE THROUGH TIME TIMES TOGETHER UNDER UNTIL USED USING ' +
  'USUALLY VARIOUS VERY WAYS WELL WERE WHAT WHEN WHERE WHICH WHILE WITH WITHIN WITHOUT WOULD YEAR YEARS').split(' '));
export const isFillerTerm = (word: string) => FILLER_TERMS.has(word.toUpperCase());

export function parseGroundedLearningTerms(raw: string, sources: Source[]): LearningTerm[] {
  const out: LearningTerm[] = [];
  const used = new Set<string>();
  for (const line of tidy(raw).split('\n')) {
    // Small models add numbering, bold or drop the SRC part; accept those variants.
    const match = line.trim().match(/^(?:[-*•]|\d+[.)])?\s*TERM\s*:\s*([^|]+?)\s*\|\s*(?:CLUE|DEFINITION)\s*:\s*(.+?)\s*(?:\|\s*SRC\s*:\s*\[?(\d+)\]?)?\s*$/i);
    if (!match) continue;
    const answer = normalizeLearningWord(match[1]);
    const clue = match[2].trim();
    if (answer.length < 3 || answer.length > 14 || used.has(answer) || clue.length < 8 || isFillerTerm(answer) ||
        clue.toUpperCase().replace(/[^A-Z]/g, '').includes(answer)) continue;
    // The word must really occur in a source passage: prefer the cited one, else any.
    const word = new RegExp(`\\b${answer}\\b`, 'i');
    const cited = sources.find(s => s.n === Number(match[3]));
    const source = cited && word.test(cited.text) ? cited : sources.find(s => word.test(s.text));
    if (!source) continue;
    used.add(answer);
    out.push({ answer, clue, src: [source.n] });
    if (out.length >= 16) break;
  }
  return out;
}

function shuffleIndexes(n: number, seed: number): number[] {
  const out = Array.from({ length: n }, (_, i) => i);
  let a = seed >>> 0;
  for (let i = n - 1; i > 0; i--) {
    a = (Math.imul(a ^ (a >>> 15), 2246822507) + 0x9E3779B9) >>> 0;
    const j = a % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Key terms + clues that really occur in the sources (shared by most project games). */
export async function termsFromSources(sources: Source[], topic = '', min = 3): Promise<LearningTerm[]> {
  const S = `SOURCES:\n${sourceBlock(sources)}\n\n`;
  const about = topic.trim() ? `Focus: ${topic.trim()}\n` : '';
  const raw = await ask(
    'You create educational word puzzles from document passages. Use ONLY words that actually occur in the provided sources. Do not invent facts. Make concise clues that do not reveal the term. Do not include answers longer than 14 letters.',
    `${S}${about}Extract up to 14 distinct important single-word terms and clues drawn from the sources. Use exactly one item per line in this format:\nTERM: WORD | CLUE: a short question or definition without the word | SRC: 1\nThe source number must identify a passage that literally contains the word. No introduction.`,
  );
  const terms = parseGroundedLearningTerms(raw, sources);
  if (terms.length < min) throw new Error('Not enough verifiable terms could be found in the project sources. Try more documents or a larger local model.');
  return terms;
}

export async function generate(projectId: string, kind: StudyResult['kind'], topic: string): Promise<StudyResult> {
  if (['quiz', 'podcast', 'crossword', 'wordsearch', 'match'].includes(kind) && !learningActivitiesEnabled(projectId)) {
    throw new Error('Enable Learning Activities in this project’s settings to generate quizzes, podcasts, or games.');
  }
  const sources = await gatherSources(projectId, topic);
  if (!sources.length) throw new Error('This project has no documents in its knowledge base yet.');
  const S = `SOURCES:\n${sourceBlock(sources)}\n\n`;
  const about = topic.trim() ? `Focus: ${topic.trim()}\n` : '';
  const base: StudyResult = { kind, createdAt: Date.now(), topic: topic.trim(), sources };

  if (kind === 'answer') {
    const t = await ask(`You answer questions from documents. ${GROUND} Be clear and short.`, `${S}QUESTION: ${topic}`);
    return { ...base, text: t };
  }
  if (kind === 'guide') {
    const t = await ask(`You write study guides. ${GROUND}`, `${S}${about}Write a study guide with: a 3-sentence summary, the key ideas as short bullet points, important terms with one-line definitions, and 3 questions to think about. Use markdown headings.`);
    return { ...base, text: t };
  }
  if (kind === 'formulas') {
    const t = await ask(
      `You write formula sheets for students. ${GROUND}`,
      `${S}${about}Write a formula sheet from the sources. Group it under short markdown headings by topic. For every formula, equation, rule, constant or key number the sources contain, give: the formula on its own line inside backticks, what each symbol means, when to use it, and a tiny worked example only if the sources give the numbers. Keep each entry to a few lines. If the sources contain no formulas, say that in one line at the top and list the key rules, definitions and numbers instead.`,
    );
    return { ...base, title: `Formula sheet${topic.trim() ? [": ", String(topic.trim())].join("") : ''}`, text: t };
  }
  if (kind === 'outline') {
    const t = await ask(`You make mind-map outlines. ${GROUND}`, `${S}${about}Make a mind-map style outline: one main topic, 3-6 branches, 2-4 short points under each branch (nested markdown bullets). Cite sources.`);
    return { ...base, text: t };
  }
  if (kind === 'cards') {
    const t = await ask(`You make flashcards. ${GROUND}`, `${S}${about}Make 8 flashcards. One per line, exactly this format:\nQ: question | A: short answer | SRC: number\nNothing else.`);
    const T = tidy(t);
    const srcOf = (x?: string) => refs(`[${(x || '').replace(/[[\]]/g, '').split(/[,\s]+/).filter(Boolean).join('][')}]`);
    let cards: Card[] = T.split('\n').map((l) => {
      const m = l.match(/Q:\s*(.+?)\s*\|\s*A:\s*(.+?)\s*(?:\|\s*(?:SRC|SOURCES?)\s*:\s*([\d,\s[\]]+))?[.\s]*$/i);
      return m ? { q: m[1].trim(), a: m[2].trim(), src: srcOf(m[3]) } : null;
    }).filter(Boolean) as Card[];
    if (!cards.length) {
      // Fallback: "Q: ..." and "A: ..." on separate lines.
      cards = [...T.matchAll(/Q:\s*(.+)\n+\s*A:\s*(.+?)(?:\s*\|?\s*SRC:\s*([\d,\s[\]]+))?\s*$/gim)].map((m) => ({ q: m[1].trim(), a: m[2].trim(), src: srcOf(m[3]).length ? srcOf(m[3]) : refs(m[0]) }));
    }
    if (!cards.length) throw new Error('The model did not produce flashcards in the expected format. Try again or use a bigger model.');
    return { ...base, cards };
  }
  if (kind === 'crossword' || kind === 'wordsearch' || kind === 'match') {
    const terms = await termsFromSources(sources, topic);
    if (kind === 'crossword') {
      const crossword = buildCrossword(terms);
      if (crossword.entries.length < 3) throw new Error('These project terms do not cross sufficiently for a crossword. Try another topic.');
      return { ...base, title: 'Project crossword', learningTerms: terms, crossword };
    }
    if (kind === 'wordsearch') {
      const wordSearch = buildWordSearch(terms);
      if (wordSearch.entries.length < 3) throw new Error('Not enough terms fit into the word-search grid. Try another topic.');
      return { ...base, title: 'Project word search', learningTerms: terms, wordSearch };
    }
    return { ...base, title: 'Project matching game', learningTerms: terms };
  }
  if (kind === 'quiz') {
    const t = await ask(`You write multiple-choice quizzes. ${GROUND}`, `${S}${about}Write 5 questions. For each, exactly:\nQ: question\nA) option\nB) option\nC) option\nD) option\nANSWER: letter\nWHY: one sentence\nSRC: number\n(blank line between questions)`);
    const T = tidy(t);
    // Split on each question start (tolerates blank lines between a question and its options).
    const blocks = T.split(/\n(?=\s*Q(?:uestion)?\s*\d*\s*[:.)])/i);
    const quiz: QuizItem[] = blocks.map((b) => {
      const q = b.match(/^\s*Q(?:uestion)?\s*\d*\s*[:.)]\s*(.+)/im)?.[1]?.trim();
      const opts = ['A', 'B', 'C', 'D'].map((L) => b.match(new RegExp(`^\\s*\\(?${L}\\s*[).:\\-–]\\s*(.+)$`, 'mi'))?.[1]?.trim()).filter(Boolean) as string[];
      const letter = (b.match(/ANSWER\s*[:-]?\s*(?:option\s*)?\(?([A-D])\b/i)?.[1] || '').toUpperCase();
      const ans = letter ? 'ABCD'.indexOf(letter) : -1; // no answer letter must never count as A
      // Reject partial/ambiguous options instead of accepting an answer that
      // points outside the parsed choices (common with small local models).
      if (!q || opts.length !== 4 || ans < 0 || ans >= opts.length ||
          opts.some(option => !option.trim())) return null;
      return { q, options: opts, answer: ans, why: b.match(/WHY:\s*(.+)/i)?.[1]?.trim() || '', src: refs(`[${(b.match(/SRC:\s*([\d,\s[\]]+)/i)?.[1] || '').replace(/[[\]]/g, '').split(/[,\s]+/).filter(Boolean).join('][')}]`) };
    }).filter(Boolean) as QuizItem[];
    if (!quiz.length) throw new Error('The model did not produce a quiz in the expected format. Try again or use a bigger model.');
    // Small models put the right answer first most of the time: shuffle the options.
    const shuffled = quiz.map((q, i) => {
      const order = shuffleIndexes(q.options.length, Date.now() + i);
      return { ...q, options: order.map((k) => q.options[k]), answer: order.indexOf(q.answer) };
    });
    return { ...base, quiz: shuffled };
  }
  if (kind === 'podcast') {
    const t = await ask(
      'You write short, lively two-person podcast conversations that explain documents. Facts must come only from the sources. Do not put source numbers in the dialogue.',
      `${S}${about}Write a 14-18 line conversation between two hosts: A (curious, asks questions) and B (explains). Natural, friendly, plain spoken English, no sound effects. Exactly this format, one line each:\nA: ...\nB: ...`,
    );
    const podcast: PodcastLine[] = t.split('\n').map((l) => {
      const m = l.match(LINE_RE);
      return m ? { host: (m[1].toUpperCase() === 'A' ? 'A' : 'B') as 'A' | 'B', text: m[2].replace(/\[\d+\]|\*/g, '').trim() } : null;
    }).filter(Boolean) as PodcastLine[];
    if (podcast.length < 4) throw new Error('The model did not write the conversation in the expected format. Try again.');
    return { ...base, podcast };
  }
  // slides (narrated, like a short explainer video)
  const t = await ask(`You make short explainer slideshows. ${GROUND}`, `${S}${about}Make 6 slides. For each slide, exactly:\nTITLE: ...\n- bullet\n- bullet\n- bullet\nSAY: one or two spoken sentences explaining the slide\nSRC: number\n(blank line between slides)`);
  const slides: Slide[] = tidy(t).split(/\n(?=\s*(?:#+\s*)?(?:Slide\s*\d+\s*[:.-]?\s*)?TITLE\s*:)/i).map((b) => {
    const title = b.match(/TITLE:\s*(.+)/i)?.[1]?.trim();
    if (!title) return null;
    const bullets = b.split('\n').filter((l) => /^\s*[-*•]\s+/.test(l)).map((l) => l.replace(/^\s*[-*•]\s+/, '').trim()).slice(0, 5);
    return { title, bullets, narration: (b.match(/SAY:\s*(.+)/i)?.[1] || bullets.join('. ')).replace(/\[\d+\]/g, '').trim(), src: [...new Set([...refs(b), ...(b.match(/SRC:\s*([\d,\s]+)/i)?.[1] || '').split(/[,\s]+/).filter(Boolean).map(Number)])] };
  }).filter(Boolean) as Slide[];
  if (!slides.length) throw new Error('The model did not make slides in the expected format. Try again.');
  return { ...base, slides };
}


// ---------------------------------------------------------------- podcast episodes
export { podcastParts, MAX_PODCAST_MINUTES };
type PodcastLength = 'short' | 'medium' | 'long';
export interface PodcastOptions {
  prompt: string; length?: PodcastLength; minutes?: number; hosts?: 1 | 2 | 3; style: PodcastStyle; research: boolean; funFacts?: boolean; title?: string;
  /** Checked between parts: true ends the episode early and keeps what is written so far. */
  shouldStop?: () => boolean;
  /**
   * Fixed outline: one part per item, each written ONLY from its own sources (news briefings:
   * one part per real story). Skips planning, and keeps parts short when a source is thin so
   * the model does not fill gaps with invented detail.
   */
  outline?: { topic: string; sources: Source[]; always?: boolean }[];
  /** Outline mode: script lines to aim for per item, to reach the chosen length. */
  linesPerItem?: number;
  /**
   * Outline mode: spoken words the episode should reach. Items are written in order until the script really has that many
   * words (the last one written gets the goodbye), so a long outline is cut short and a thin one is not padded. Items left
   * over are simply not used; `onItemsUsed` says how many were.
   */
  targetWords?: number;
  /** The caller adds the opening greeting itself: the first part must not welcome listeners. */
  noWelcome?: boolean;
  onItemsUsed?: (count: number) => void;
  /** Outline mode: a rule every part must follow (e.g. topics never to bring up). */
  rules?: string;
  /** Outline mode: who speaks in each part (e.g. the anchor and that topic's expert). */
  castFor?: (index: number) => string | undefined;
  /** Fresh sources for one part's topic. Long episodes use it so each part draws on different passages. */
  sourcesFor?: (topic: string) => Promise<Source[]>;
}

/** Parts per planning call; a phone model plans a dozen topics reliably, not forty. */
const PLAN_BATCH = 12;
const SEGMENT_RE = (i: number) => new RegExp(`(?:SEGMENT|PART)\\s*${i}\\s*[:.)\\-–]\\s*(.+)`, 'i');


/**
 * Each written part is its own model call (sources + outline + the last lines), so an hour-long
 * episode needs the same context as a short one: about 3000 tokens. Returns a warning when the
 * loaded model's context is smaller than that.
 */
export function podcastContextWarning(): string | null {
  try {
    const { llmService } = require('../services/llm');
    const ctx = Number(llmService.getPerformanceSettings?.()?.contextLength) || 0;
    if (ctx && ctx < 3000) return `The model's context is ${ctx} tokens. Raise it to at least 4096 in the text model settings so each part can read its sources.`;
  } catch (skippedError) { /* no model yet */ logIgnored('engine.ts line 376')(skippedError); }
  return null;
}

/** The loaded model's last measured speed in tokens a second, or undefined before it has written anything. */
export function modelSpeed(): number | undefined {
  try {
    const { llmService } = require('../services/llm');
    const tps = Number(llmService.getPerformanceStats?.()?.lastTokensPerSecond) || 0;
    return tps > 0 ? tps : undefined;
  } catch { return undefined; }
}

/** Sources for a long part must not repeat the same passages: merge new ones into the episode's list. */
export function mergeEpisodeSources(all: Source[], fresh: Source[]): { all: Source[]; part: Source[] } {
  const part: Source[] = [];
  const next = [...all];
  for (const f of fresh) {
    const known = next.find((x) => x.text === f.text);
    if (known) { part.push(known); continue; }
    const added = { ...f, n: next.length + 1 };
    next.push(added); part.push(added);
  }
  return { all: next, part };
}

/** Extra research: offline library (Kiwix) first, then the web when online and not in off-grid mode. */
async function researchSources(query: string, startN: number, onStep: (m: string) => void): Promise<Source[]> {
  const out: Source[] = [];
  try {
    onStep('Researching the offline library…');
    const { searchLibrary, readArticle } = require('../atlasTools/offlineLibrary');
    const hits = await searchLibrary(query, 3);
    for (const h of hits.slice(0, 2)) {
      try {
        const a = await readArticle(h.uri, h.path, 900);
        out.push({ n: startN + out.length, doc: `${h.library}: ${a.title}`, part: 1, text: a.text.replace(/\s+/g, ' ').slice(0, 800), origin: 'library' });
      } catch (skippedError) { /* skip */ logIgnored('engine.ts line 413')(skippedError); }
    }
  } catch (skippedError) { /* no library */ logIgnored('engine.ts line 415')(skippedError); }
  try {
    const { offGridOn } = require('../atlasTools/offGridState');
    if (!offGridOn()) {
      onStep('Researching the web…');
      const { searchWeb } = require('../services/tools/webSearchProviders');
      const r = await searchWeb(query, (q: string) => require('../services/tools/braveSearch').braveSearch(q));
      for (const w of r.results.slice(0, 3)) {
        if (!w.snippet) continue;
        out.push({ n: startN + out.length, doc: w.title, part: 1, text: w.snippet.slice(0, 600), origin: 'web', url: w.url });
      }
    }
  } catch (skippedError) { /* offline */ logIgnored('engine.ts line 427')(skippedError); }
  return out;
}

/**
 * Makes a podcast episode in steps (plan, then each segment) so it can be longer than the
 * model's memory: from the project sources, an optional prompt and optional extra research.
 */
export async function generatePodcast(projectId: string, opts: PodcastOptions, onStep: (m: string) => void = () => undefined): Promise<StudyResult> {
  if (!learningActivitiesEnabled(projectId)) throw new Error('Enable Learning Activities in Project Settings before generating a podcast.');
  onStep('Reading your sources…');
  // With extra research on, leave room in the model's memory for the research sources.
  let sources = await gatherSources(projectId, opts.prompt, { share: opts.research ? 0.6 : 1 });
  if (opts.research) {
    const extra = await researchSources(opts.prompt || sources.map((x) => x.doc).slice(0, 2).join(' '), sources.length + 1, onStep);
    sources = trimSources([...sources, ...extra]);
  }
  if (!sources.length) throw new Error('No sources: add documents to this project, or turn on extra research.');
  const chunkCache: { all?: any[] } = {};
  return writeEpisode(sources, { ...opts, sourcesFor: opts.sourcesFor ?? ((topic) => gatherSources(projectId, topic, { cache: chunkCache })) }, onStep);
}

/** Writes the episode script from ready-made sources (projects, the daily briefing, ...). */
const parseLines = (t: string, hosts: number): PodcastLine[] => t.split('\n').map((l) => {
  const m = l.match(LINE_RE);
  if (!m) return null;
  const h = m[1].toUpperCase() as 'A' | 'B' | 'C';
  const text = m[2].replace(/\[\d+\]|\*/g, '').trim();
  return text ? { host: hosts === 1 ? 'A' : hosts === 2 && h === 'C' ? 'B' : h, text } : null;
}).filter(Boolean) as PodcastLine[];

/** Lines a part may have: about one per 180 characters of source, 3 to 8. */
export const outlineLines = (sources: Source[]) =>
  Math.max(3, Math.min(8, Math.round(sources.reduce((n, x) => n + x.text.length, 0) / 180)));

const normal = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const words = (t: string) => new Set(normal(t).split(' ').filter((w) => w.length > 3));
/** Drops lines that say again what an earlier line already said (same words, or nearly): the model sometimes pads. */
export function withoutRepeats(fresh: PodcastLine[], before: PodcastLine[]): PodcastLine[] {
  const seen = before.map((l) => ({ n: normal(l.text), w: words(l.text) }));
  const out: PodcastLine[] = [];
  for (const l of fresh) {
    const n = normal(l.text), w = words(l.text);
    const same = seen.some((s) => {
      if (s.n === n) return true;
      if (w.size < 5 || s.w.size < 5) return false;
      let shared = 0; w.forEach((x) => { if (s.w.has(x)) shared++; });
      return shared / Math.min(w.size, s.w.size) >= 0.7;
    });
    if (same) continue;
    seen.push({ n, w }); out.push(l);
  }
  return out;
}

/** Where an item sits in the episode, as an instruction for the writer. */
function placement(spot: { first: boolean; last: boolean }, noWelcome?: boolean): string {
  if (spot.first && spot.last) return `This is the WHOLE episode: ${noWelcome ? 'cover it' : 'welcome listeners, cover it'}, then say goodbye.`;
  if (spot.first) return noWelcome ? 'This is the FIRST item: a greeting was already said, so start straight into it.' : 'This is the START: A welcomes listeners and names the episode, then covers this item.';
  return spot.last ? 'This is the LAST item: cover it, then a one-line wrap-up and goodbye.' : 'Move on to this item with a short natural transition.';
}

/** How many lines an item gets: never more than its source can fill (no padding), but as many as the chosen length needs. */
const itemLines = (opts: PodcastOptions, sources: Source[]): number =>
  (opts.linesPerItem ? Math.min(opts.linesPerItem, Math.max(4, Math.round(sources.reduce((k, x) => k + x.text.length, 0) / 80))) : outlineLines(sources));

/** With a length to reach, ask for about n lines (the hosts may explain why the story matters, from the source); otherwise at most n. */
const howManyLines = (opts: PodcastOptions, n: number): string =>
  (opts.linesPerItem ? `Write about ${n} lines (no fewer than ${Math.max(3, n - 2)}), each 1-2 sentences; never repeat a line already said` : `Write at most ${n} lines (each 1-2 sentences)`);

async function writeOutlinedEpisode(
  outline: { topic: string; sources: Source[]; always?: boolean }[], opts: PodcastOptions,
  cfg: { cast: string; fmt: string; style: string; hosts: number; onStep: (m: string) => void },
): Promise<StudyResult> {
  const { onStep } = cfg;
  const title = opts.title || opts.prompt || 'Episode';
  const lines: PodcastLine[] = [];
  const all: Source[] = [];
  const wordCount = () => lines.reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0);
  let used = 0;
  let finished = false;
  const storyStarts: number[] = [];
  /** The lines written for each outline item, so a short script can be deepened story by story. */
  const segments: { item: number; lines: PodcastLine[] }[] = [];
  for (let i = 0; i < outline.length; i++) {
    if (opts.shouldStop?.() && lines.length >= 4) break;
    // Once the length is reached only the items marked `always` (a fun fact) are still written.
    if (finished && !outline[i].always) continue;
    // Only the number: an outline item is often a headline, which would spoil the show.
    onStep(`Writing part ${i + 1} of ${outline.length}…`);
    const part = outline[i];
    part.sources.forEach((x) => all.push(x));
    const n = itemLines(opts, part.sources);
    // With a word target, this is the last item once it should bring the script to the target (or when none are left).
    const reaches = !!opts.targetWords && wordCount() + n * 12 >= opts.targetWords;
    const alwaysAfter = outline.slice(i + 1).some((o) => o.always);
    const last = i === outline.length - 1 || ((reaches || finished) && !alwaysAfter);
    const where = placement({ first: i === 0, last }, opts.noWelcome);
    const recap = lines.slice(-3).map((l) => `${l.host}: ${l.text}`).join('\n');
    const covered = outline.slice(Math.max(0, i - COVERED_SHOWN), i).map((o) => `- ${o.topic.slice(0, 60)}`).join('\n');
    const howMany = howManyLines(opts, n);
    const cast = opts.castFor?.(i) ?? cfg.cast;
    const t = await ask(
      'You write natural spoken scripts from sources. Say ONLY what the sources say: never add names, numbers, dates, places or quotes that are not in them. Never tell the listener what to feel or think about the subject. Never mention source numbers.',
      `SOURCES:\n${sourceBlock(fitSources(part.sources, activeModelSpeeds().prefill))}\n\nEpisode: "${title}". Style: ${cfg.style}. Cast: ${cast}.\nThis item: ${part.topic}\n${where}\n${recap ? ["Last lines so far:\n", String(recap), "\n"].join("") : ''}${covered ? ["Already covered (do not repeat or retell these):\n", String(covered), "\n"].join("") : ''}${opts.rules ? ["", String(opts.rules), "\n"].join("") : ''}${howMany}, exactly in this format:\n${cfg.fmt}`,
    );
    const written = withoutRepeats(parseLines(t, cfg.hosts).slice(0, n + 2), lines);
    if (lines.length && written.length) storyStarts.push(lines.length);
    lines.push(...written);
    if (written.length) segments.push({ item: i, lines: written });
    if (!part.always) used++;
    if (reaches) finished = true;
    if (last) break;
  }
  opts.onItemsUsed?.(used);
  if (lines.length < 2) throw new Error('The model did not write the script in the expected format. Try again or use a bigger model.');
  // Fewer stories than the length needs, or a model that wrote short: go back over the stories, in order, and add depth
  // (background, who is affected, what to watch for, from the same sources) until the script reaches the length chosen.
  if (opts.targetWords) {
    // Each deepening call re-reads the item's sources, so the calls are capped: one pass over the stories, in order, and at most about
    // one extra call per four minutes of the episode. A 20-minute briefing used to make a call for every story twice over.
    let deepenCalls = Math.max(2, Math.ceil((opts.minutes ?? 6) / 4));
    for (let pass = 0; pass < 1 && wordCount() < opts.targetWords * 0.9; pass++) {
      for (const seg of segments) {
        if (opts.shouldStop?.() || wordCount() >= opts.targetWords * 0.95 || deepenCalls <= 0) break;
        deepenCalls -= 1;
        const part = outline[seg.item];
        if (part.always) continue;
        // A story can only be deepened as far as its source goes: a headline with a sentence of detail told again and again is where the repeats came from.
        const room = Math.floor(part.sources.reduce((k, x) => k + x.text.length, 0) / 90) - seg.lines.length;
        if (room < 2) continue;
        onStep(`Adding more detail to story ${segments.indexOf(seg) + 1}…`);
        const missing = Math.min(room, Math.max(2, Math.min(6, Math.ceil((opts.targetWords - wordCount()) / 20 / Math.max(1, segments.length)))));
        try {
          const t = await ask(
            'You write natural spoken scripts from sources. Say ONLY what the sources say: never add names, numbers, dates, places or quotes that are not in them. Never tell the listener what to feel or think. Never mention source numbers.',
            `SOURCES:\n${sourceBlock(fitSources(part.sources, activeModelSpeeds().prefill))}\n\nEpisode: "${title}". Style: ${cfg.style}. Cast: ${opts.castFor?.(seg.item) ?? cfg.cast}.\nThis item: ${part.topic}\nThe item was already covered with these lines:\n${seg.lines.map((l) => ["", String(l.host), ": ", String(l.text)].join("")).join('\n')}\n\nGo deeper: write ${missing} MORE lines that continue straight on, adding the background, who is affected and what to watch for, using only details the sources give. Add only facts the lines above have not said; if the sources hold nothing more, write fewer lines. Do not repeat or greet.${opts.rules ? ["\n", String(opts.rules)].join("") : ''}\nExactly this format:\n${cfg.fmt}`,
          );
          // Against everything written so far, in every story, not only the first pass: a deepening pass repeated the one before it.
          const more = withoutRepeats(parseLines(t, cfg.hosts).slice(0, missing + 1), segments.flatMap((s) => s.lines));
          if (more.length) seg.lines.push(...more);
        } catch (skippedError) { /* the story keeps the lines it has */ logIgnored('engine.ts line 564')(skippedError); }
      }
    }
    // Put the script back together in order (the story starts move with the added lines).
    lines.length = 0; storyStarts.length = 0;
    for (const seg of segments) { if (lines.length) storyStarts.push(lines.length); lines.push(...seg.lines); }
  }
  return { kind: 'podcast', createdAt: Date.now(), topic: opts.prompt, title, sources: all.slice(0, 60), podcast: lines, hosts: cfg.hosts, storyStarts, storyItems: segments.map((s) => s.item) };
}

export async function writeEpisode(sources: Source[], opts: PodcastOptions, onStep: (m: string) => void = () => undefined): Promise<StudyResult> {
  const S = `SOURCES:\n${sourceBlock(sources)}\n\n`;
  // About 1.5 minutes of speech per written part (10 lines of ~25 words).
  const minutes = clampMinutes(opts.minutes ?? (opts.length === 'short' ? 3 : opts.length === 'long' ? 10 : 6));
  const nSeg = podcastParts(minutes);
  const format = formatOf(opts.style);
  const hosts = hostsFor(opts.style, opts.hosts);
  const cast = hosts === 1
    ? 'ONE narrator (A) speaking alone, like a solo podcast'
    : hosts === 3
      ? 'THREE hosts: A (curious host), B (explains), C (adds practical tips and examples)'
      : 'TWO hosts: A (curious, asks questions) and B (explains)';
  const fmt = hosts === 1 ? 'A: ...' : hosts === 3 ? 'A: ...\nB: ...\nC: ...' : 'A: ...\nB: ...';
  const style = format.style;

  if (opts.outline?.length) return writeOutlinedEpisode(opts.outline, opts, { cast, fmt, style, hosts, onStep });
  onStep('Planning the episode…');
  const ask0 = opts.prompt ? `The listener asked for: ${opts.prompt}\n` : 'Pick the most interesting angle in these sources yourself.\n';
  // Short episodes are planned in one call. Long ones are planned a dozen parts at a time, each
  // call seeing the parts so far, so a 60-minute episode has a real outline instead of repeats.
  let title = opts.title || '';
  const topics: string[] = [];
  for (let from = 1; from <= nSeg; from += PLAN_BATCH) {
    const to = Math.min(nSeg, from + PLAN_BATCH - 1);
    const batchList = Array.from({ length: to - from + 1 }, (_, i) => `SEGMENT ${from + i}: one-line topic`).join('\n');
    const so_far = topics.length ? `Parts planned so far (do not repeat them):\n${topics.map((t, i) => ["", String(i + 1), ". ", String(t)].join("")).join('\n')}\n` : '';
    const ending = to === nSeg ? (nSeg > 1 ? `The last part (${nSeg}) is the wrap-up with key takeaways.\n` : '') : 'More parts follow after these.\n';
    const plan = await ask(
      'You plan podcast episodes based only on the given sources.',
      `${S}${ask0}Style: ${style}. Length: about ${minutes} minutes, in ${nSeg} parts.\n${format.plan ? ["", String(format.plan), "\n"].join("") : ''}${so_far}${ending}Reply exactly:\n${from === 1 ? 'TITLE: catchy episode title\n' : ''}${batchList}`,
    );
    const P = plan.replace(/\*\*|__/g, '');
    if (from === 1 && !title) title = (P.match(/TITLE\s*:\s*(.+)/i)?.[1] || opts.prompt || 'Episode').replace(/["*]/g, '').trim();
    for (let i = from; i <= to; i++) {
      const topic = P.match(SEGMENT_RE(i))?.[1]?.replace(/["*]/g, '').trim();
      if (topic) topics.push(topic);
    }
    if (topics.length < to) {
      const known = [...topics];
      while (topics.length < to) topics.push(topics.length === nSeg - 1 && nSeg > 1 ? 'key takeaways and wrap-up' : `more about ${known[topics.length % Math.max(1, known.length)] || opts.prompt || 'the topic'}`);
    }
  }
  if (!title) title = (opts.prompt || 'Episode').trim();
  if (!topics.length) topics.push(opts.prompt || 'the main ideas');

  const lines: PodcastLine[] = [];
  const parse = (t: string) => parseLines(t, hosts);

  let episodeSources = sources;
  let stoppedEarly = false;
  for (let i = 0; i < topics.length; i++) {
    if (opts.shouldStop?.() && lines.length >= 4) { stoppedEarly = true; break; } // keep what is written
    onStep(`Writing part ${i + 1} of ${topics.length}…`);
    // Long episodes: each part reads passages found for its own topic.
    let partSources = sources;
    if (opts.sourcesFor && topics.length > PLAN_BATCH / 2) {
      try {
        const merged = mergeEpisodeSources(episodeSources, await opts.sourcesFor(topics[i]));
        episodeSources = merged.all;
        if (merged.part.length) partSources = merged.part;
      } catch (skippedError) { /* keep the base sources */ logIgnored('engine.ts line 634')(skippedError); }
    }
    const PS = `SOURCES:\n${sourceBlock(partSources)}\n\n`;
    const outline = topics.length > 3 ? `Episode outline (for context, write only the part below):\n${topics.map((t, k) => ["", String(k + 1), ". ", String(t)].join("")).join('\n')}\n` : '';
    const recap = lines.slice(-4).map((l) => `${l.host}: ${l.text}`).join('\n');
    const where = topics.length === 1 ? 'This is the WHOLE episode: A welcomes listeners and introduces the title, the topic is covered, then a short wrap-up and goodbye.' : i === 0 ? 'This is the START: A welcomes listeners and introduces the episode title.' : i === topics.length - 1 ? 'This is the LAST part: finish the topic, then wrap up with a short summary and goodbye.' : 'This is the MIDDLE: continue naturally from the last lines.';
    const t = await ask(
      'You write natural podcast scripts. Facts must come only from the sources. Never mention source numbers in the script.',
      `${PS}Episode: "${title}". Style: ${style}. Cast: ${cast}.\n${outline}This part is about: ${topics[i]}\n${where}\n${opts.funFacts ? 'End this part with one short fun fact related to it, introduced as a fun fact. Use only facts you are sure are true.\n' : ''}${format.write ? ["", String(format.write), "\n"].join("") : ''}${recap ? ["Last lines so far:\n", String(recap), "\n"].join("") : ''}Write about 10 lines (each 1-3 sentences), one line each, exactly in this format:\n${fmt}`,
    );
    lines.push(...parse(t));
  }
  if (stoppedEarly) {
    // Ended by the person: close the episode properly instead of cutting off mid-topic.
    onStep('Writing the ending…');
    try {
      const recap = lines.slice(-4).map((l) => `${l.host}: ${l.text}`).join('\n');
      const t = await ask(
        'You write natural podcast scripts. Never mention source numbers in the script.',
        `Episode: "${title}". Style: ${style}. Cast: ${cast}.\nThe episode ends here. Write a short wrap-up in about 4 lines: a one-sentence summary of what was covered, then a goodbye.\nLast lines so far:\n${recap}\nExactly this format:\n${fmt}`,
      );
      lines.push(...parse(t));
    } catch (skippedError) { /* the episode is still complete enough without it */ logIgnored('engine.ts line 656')(skippedError); }
  }
  if (lines.length < 4) throw new Error('The model did not write the conversation in the expected format. Try again or use a bigger model.');
  return { kind: 'podcast', createdAt: Date.now(), topic: opts.prompt, title, sources: episodeSources.slice(0, 60), podcast: lines, hosts };
}
