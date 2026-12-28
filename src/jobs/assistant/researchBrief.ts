/**
 * Employer brief building blocks: fact extraction with exact passages, three job priorities, reusable prompt
 * context and the person-readable markdown brief.
 */
import type {
  EmployerBrief, EmployerPriority, FactKind, ResearchFact, ResearchSource, ResearchTopic,
} from './searchTypes';
import { normalizeTitle } from './sources';
import type { FetchedPage, EmployerResearchInput } from './researchTypes';

const clean = (value: string): string => String(value ?? '').replace(/\s+/g, ' ').trim();

interface TopicPattern {
  topic: ResearchTopic;
  pattern: RegExp;
  question: string;
}

const TOPIC_PATTERNS: TopicPattern[] = [
  { topic: 'services', pattern: /\b(?:services?|provides?|offers?|solutions?|speciali[sz]es?|platform|products?)\b/i, question: 'What services does the employer provide?' },
  { topic: 'financial', pattern: /\b(?:revenue|assets|deposits|earnings|annual report|10-k|fiscal|billion|million)\b/i, question: 'What public financial information is available?' },
  { topic: 'business-model', pattern: /\b(?:business model|subscription|clients?|consulting|lending|non-?profit|saas|fees?)\b/i, question: 'How does the employer make money?' },
  { topic: 'department', pattern: /\b(?:department|team|division|finance|accounting|audit|operations|risk)\b/i, question: 'What does the department do?' },
  { topic: 'values', pattern: /\b(?:values?|mission|vision|integrity|community|culture|commitment)\b/i, question: 'What values does the employer state?' },
  { topic: 'recent-development', pattern: /\b(?:announced|launched|acquired|acquisition|merger|opened|expanded|partnership|recently|in 20\d\d)\b/i, question: 'What are recent developments?' },
  { topic: 'industry-challenge', pattern: /\b(?:challenges?|regulat\w*|competition|shortage|pressure|cybersecurity|compliance)\b/i, question: 'What industry challenges affect the employer?' },
];

const REQUIRED_TOPICS: ResearchTopic[] = ['services', 'business-model', 'department', 'values', 'recent-development', 'industry-challenge'];

export function sentences(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n+|(?<=[.!?])\s+/)
    .map((line) => clean(line).replace(/^[-*•·]\s*/, ''))
    .filter((line) => line.length >= 30 && line.length <= 360);
}

interface FactPassageArgs {
  passage: string;
  page: FetchedPage;
  kind: 'official' | 'careers' | 'third-party';
  retrievedAt: number;
  index: number;
}

function factForPassage(args: FactPassageArgs): ResearchFact | undefined {
  const { passage, page, kind, retrievedAt, index } = args;
  const match = TOPIC_PATTERNS.find((item) => item.pattern.test(passage));
  if (!match) return undefined;
  const factKind: FactKind = kind === 'third-party' ? 'third-party-report' : 'employer-claim';
  return {
    id: `fact-${index + 1}`,
    topic: match.topic,
    text: passage,
    kind: factKind,
    sourceUrl: page.url,
    ...(page.title ? { sourceTitle: page.title } : {}),
    retrievedAt,
    passage,
  };
}

export function factsFromPage(input: { page: FetchedPage; kind: 'official' | 'careers' | 'third-party'; retrievedAt: number; startIndex: number }): ResearchFact[] {
  const out: ResearchFact[] = [];
  const seen = new Set<string>();
  for (const passage of sentences(input.page.text)) {
    if (seen.has(passage.toLowerCase())) continue;
    const fact = factForPassage({
      passage, page: input.page, kind: input.kind, retrievedAt: input.retrievedAt, index: input.startIndex + out.length,
    });
    if (!fact) continue;
    seen.add(passage.toLowerCase());
    out.push(fact);
    if (out.length >= 8) break;
  }
  return out;
}

function topicLabel(topic: ResearchTopic): string {
  return topic.replace(/-/g, ' ');
}

/** Unknowns for research topics that the verified facts did not cover. */
export function missingTopicUnknowns(facts: ResearchFact[]): string[] {
  const covered = new Set(facts.filter((fact) => fact.kind !== 'inferred').map((fact) => fact.topic));
  const out: string[] = [];
  for (const topic of REQUIRED_TOPICS) {
    if (covered.has(topic)) continue;
    const question = TOPIC_PATTERNS.find((item) => item.topic === topic)?.question ?? `What is known about ${topicLabel(topic)}?`;
    out.push(`${question} (not found in verified research)`);
  }
  return out;
}

const STOP = new Set(['the', 'and', 'with', 'that', 'this', 'from', 'your', 'will', 'have', 'for', 'are', 'not', 'you', 'our', 'their', 'they', 'into', 'about', 'work', 'role', 'team']);

function keyWords(text: string): string[] {
  return Array.from(new Set(normalizeTitle(text).split(' ').filter((word) => word.length > 3 && !STOP.has(word))));
}

function bestExperience(text: string, experiences: string[]): { candidateExperience?: string; experiencePrompt?: string } {
  const wanted = keyWords(text);
  let best: { text: string; score: number } | undefined;
  for (const experience of experiences) {
    const words = new Set(keyWords(experience));
    const score = wanted.filter((word) => words.has(word)).length;
    if (score > 0 && (!best || score > best.score)) best = { text: experience, score };
  }
  if (best) return { candidateExperience: best.text };
  return { experiencePrompt: `Ask the candidate for a confirmed experience that shows this priority with real facts and numbers: ${text}` };
}

const DUTY_VERB = /\b(?:manage|prepare|perform|analy[sz]e|review|support|lead|develop|ensure|maintain|reconcile|audit|report|build|own|deliver|coordinate|monitor|assist|drive|create)\b/i;

function addDuty(out: string[], value: string): void {
  const text = clean(value).replace(/^[-*•·\d.)]+\s*/, '').replace(/[.]+$/, '');
  if (text.length < 15 || text.length > 220) return;
  if (out.some((item) => item.toLowerCase() === text.toLowerCase())) return;
  out.push(text);
}

export function postingDuties(input: Pick<EmployerResearchInput, 'responsibilities' | 'postingText'>): string[] {
  const out: string[] = [];
  for (const item of input.responsibilities ?? []) addDuty(out, item);
  for (const line of (input.postingText ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const trimmed = clean(line);
    if (!trimmed) continue;
    if (/^[-*•·]\s+/.test(trimmed) || DUTY_VERB.test(trimmed)) addDuty(out, trimmed);
    if (out.length >= 6) break;
  }
  return out.slice(0, 6);
}

export function buildPriorities(input: EmployerResearchInput, facts: ResearchFact[]): EmployerPriority[] {
  const priorities: EmployerPriority[] = [];
  const postingUrl = input.postingUrl ? [input.postingUrl] : [];
  const experiences = (input.candidateExperiences ?? []).map(clean).filter(Boolean);
  for (const duty of postingDuties(input)) {
    if (priorities.length >= 3) break;
    priorities.push({ priority: duty, sourceUrls: postingUrl, supportingPassage: duty, ...bestExperience(duty, experiences) });
  }
  for (const fact of facts) {
    if (priorities.length >= 3) break;
    if (fact.kind === 'inferred') continue;
    if (priorities.some((item) => item.supportingPassage.toLowerCase() === fact.passage.toLowerCase())) continue;
    priorities.push({
      priority: `Employer focus (${topicLabel(fact.topic)}): ${fact.text}`,
      sourceUrls: fact.sourceUrl ? [fact.sourceUrl] : [],
      supportingPassage: fact.passage,
      ...bestExperience(`${fact.topic} ${fact.text}`, experiences),
    });
  }
  const fallbacks = ['The main duties described in the verified posting', 'The tools, controls and results the role owns', 'The coordination and reporting the role requires'];
  let index = 0;
  while (priorities.length < 3) {
    const priority = `${fallbacks[index % fallbacks.length]} (not confirmed by research; ask the employer)`;
    priorities.push({
      priority,
      sourceUrls: postingUrl,
      supportingPassage: input.postingText ? clean(input.postingText).slice(0, 240) : '',
      ...bestExperience(priority, experiences),
    });
    index += 1;
  }
  return priorities.slice(0, 3);
}

export function inferredInterviewTopics(
  input: EmployerResearchInput,
  startIndex: number,
  at: number,
): ResearchFact[] {
  const out: ResearchFact[] = [];
  const source = [input.title, ...(input.responsibilities ?? [])].filter(Boolean);
  if (input.postingText) source.push(...postingDuties(input).slice(0, 2));
  const seen = new Set<string>();
  for (const topic of source) {
    const text = clean(topic);
    if (text.length < 8 || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    out.push({
      id: `fact-inferred-${startIndex + out.length + 1}`,
      topic: 'other',
      text: `An interview may ask for a confirmed example about: ${text}`,
      kind: 'inferred',
      ...(input.postingUrl ? { sourceUrl: input.postingUrl } : {}),
      retrievedAt: at,
      passage: '',
      inferenceNote: 'Inferred from the job title, posting duties or responsibilities. The employer did not state this.',
    });
    if (out.length >= 3) break;
  }
  return out;
}

/** Reusable plain-text context for application drafting and interview practice. */
export function briefAsPromptContext(brief: EmployerBrief): string {
  const lines = [
    `EMPLOYER BRIEF: ${brief.employer} (${brief.title})`,
    `Identity: ${brief.identity.confidence}. ${brief.identity.notes.join(' ')}`,
    'THREE PRIORITIES:',
    ...brief.priorities.map((priority, index) => `${index + 1}. ${priority.priority} | source: ${priority.sourceUrls.join(', ') || 'verified posting'} | passage: ${priority.supportingPassage || '(none)'} | candidate experience: ${priority.candidateExperience ?? priority.experiencePrompt ?? 'ask the candidate'}`),
    'VERIFIED FACTS:',
    ...brief.facts.map((fact) => `- [${fact.kind}] ${fact.text} (source: ${fact.sourceUrl ?? 'none'}, retrieved ${new Date(fact.retrievedAt).toISOString().slice(0, 10)}, passage: ${fact.passage || fact.inferenceNote || ''})`),
    `STILL UNKNOWN: ${brief.unknowns.join(' | ') || 'none listed'}`,
    brief.liveExecution === 'live' ? 'Live research ran.' : 'Live execution was not run; this brief comes from local fixtures.',
  ];
  return lines.join('\n');
}

function factLine(fact: ResearchFact): string {
  const day = new Date(fact.retrievedAt).toISOString().slice(0, 10);
  const attribution = fact.kind === 'inferred'
    ? `[inferred] ${fact.inferenceNote ?? 'Inferred, not stated by the employer.'}`
    : `[${fact.kind}] source: ${fact.sourceUrl} | retrieved ${day} | passage: "${fact.passage}"`;
  return `- ${fact.text} — ${attribution}`;
}

function priorityLines(priority: EmployerPriority, index: number): string[] {
  return [
    `${index + 1}. **${priority.priority}**`,
    `   - Source: ${priority.sourceUrls.length ? priority.sourceUrls.join(', ') : 'verified posting (no URL supplied)'}`,
    `   - Supporting passage: ${priority.supportingPassage || '(not available)'}`,
    `   - Candidate experience: ${priority.candidateExperience ?? priority.experiencePrompt ?? 'Ask the candidate for a confirmed example.'}`,
  ];
}

/** Short markdown brief for the person: priorities, sources, candidate experiences and unknowns. */
export function briefMarkdown(brief: EmployerBrief): string {
  const day = (at: number) => new Date(at).toISOString().slice(0, 10);
  const sourceLines = brief.sources.map((source: ResearchSource) => `- [${source.kind}] ${source.title ?? source.url} — ${source.url} (retrieved ${day(source.retrievedAt)})`);
  const lines = [
    `# Employer brief: ${brief.employer} — ${brief.title}`,
    '',
    `Identity: **${brief.identity.confidence}**. ${brief.identity.notes.join(' ')}`,
    '',
    '## Three priorities',
    ...brief.priorities.flatMap(priorityLines),
    '',
    '## Verified research facts',
    ...(brief.facts.length ? brief.facts.map(factLine) : ['- None. Use the verified posting details only.']),
    '',
    '## Sources',
    ...(sourceLines.length ? sourceLines : ['- No research sources were verified.']),
    '',
    '## Still unknown',
    ...(brief.unknowns.length ? brief.unknowns.map((item) => `- ${item}`) : ['- Nothing else listed.']),
    '',
    brief.liveExecution === 'live' ? 'Research ran with live sources.' : 'Live execution was not run. This brief comes from local fixtures and is marked unverified for live sources.',
  ];
  return lines.join('\n');
}
