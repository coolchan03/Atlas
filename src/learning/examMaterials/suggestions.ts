/**
 * Optional AI source suggestions (Stage 3, S3-03). The model is a helper only: it may pick from the hand-checked catalog
 * and rank the person's own imported documents. It can never add a URL that is not in the catalog. When no model is
 * available, or the answer fails, the curated matches and user documents are shown with an honest message.
 */
import { EXAM_SOURCES, EXAM_LEVEL_LABEL, normalizeSourceUrl, sourceForUrl, type ExamLevel, type ExamSource } from './catalog';
import { searchWords, sourcesForTopic } from './search';

/** Calls a text model with a system and a user message. Injected so tests and other screens can supply their own. */
export type ModelCaller = (system: string, user: string) => Promise<string>;

export interface UserDocument {
  id: string;
  title: string;
  projectId: string;
  projectName: string;
  /** Optional short description of the file or what it covers. */
  note?: string;
}

export interface ExamSourceSuggestion {
  id: string;
  kind: 'catalog' | 'user-document';
  title: string;
  organization?: string;
  url?: string;
  citation: string;
  reason: string;
  license?: string;
  attribution?: string;
  verified: boolean;
  /** Where the link goes for a user document. */
  projectId?: string;
  catalogId?: string;
}

export interface SuggestSourcesInput {
  topic: string;
  level?: ExamLevel;
  userDocuments?: UserDocument[];
  catalog?: ExamSource[];
  model?: ModelCaller | null;
}

export interface SuggestSourcesResult {
  topic: string;
  suggestions: ExamSourceSuggestion[];
  catalogMatches: ExamSource[];
  /** URLs the model returned that are not in the catalog; they were refused and are never shown as sources. */
  rejectedUrls: string[];
  usedModel: boolean;
  fallbackUsed: boolean;
  /** Plain, honest message about the model or the result. */
  message: string;
}

export const NO_MODEL_MESSAGE =
  'AI suggestions need a downloaded local model. Showing matches from the open source list and your own imported documents instead.';
export const VERIFY_SUGGESTION_NOTE =
  'AI suggestions are a starting point only. Check the license and read the source before you rely on it.';
const MAX_SUGGESTIONS = 6;

function catalogSuggestion(source: ExamSource, reason: string): ExamSourceSuggestion {
  return {
    id: `catalog-${source.id}`,
    kind: 'catalog',
    title: source.title,
    organization: source.organization,
    url: source.url,
    citation: `${source.title} (${source.organization}). ${source.url}. License: ${source.license}`,
    reason,
    license: source.license,
    attribution: source.attribution,
    verified: true,
    catalogId: source.id,
  };
}

/** Ranks the person's own documents for a topic by words in the title, note and project name. Pure. */
export function userDocumentSuggestions(topic: string, documents: UserDocument[], limit = 4): ExamSourceSuggestion[] {
  const words = searchWords(topic);
  if (!words.length || !documents.length) return [];
  const ranked = documents
    .map((doc) => {
      const title = doc.title.toLowerCase();
      const rest = `${doc.note ?? ''} ${doc.projectName}`.toLowerCase();
      let score = 0;
      for (const word of words) {
        if (title.includes(word)) score += 4;
        else if (rest.includes(word)) score += 2;
      }
      return { doc, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title))
    .slice(0, limit);
  return ranked.map(({ doc, score }) => ({
    id: `doc-${doc.id}`,
    kind: 'user-document',
    title: doc.title,
    organization: doc.projectName,
    citation: `Your imported document: ${doc.title} (project: ${doc.projectName})`,
    reason: `From your own documents. Matched topic words in the title or project notes (score ${score}).`,
    verified: true,
    projectId: doc.projectId,
  }));
}

interface PromptInput { topic: string; level: ExamLevel; catalog: ExamSource[]; userDocs: UserDocument[] }

function buildPrompt({ topic, level, catalog, userDocs }: PromptInput): string {
  const lines = catalog.map((source) => `- id=${source.id} | ${source.title} | ${source.organization} | ${source.url} | ${source.license}`).join('\n');
  const docs = userDocs.slice(0, 40).map((doc) => `- document id=${doc.id} | ${doc.title} | project ${doc.projectName}`).join('\n');
  return [
    `Topic or exam: ${topic}`,
    `Level: ${EXAM_LEVEL_LABEL[level]}`,
    '',
    'Pick the most useful open or legally accessible sources for this topic from the catalog below.',
    'Return only a JSON array of at most 4 objects: [{"id": "<catalog id>", "reason": "one short sentence"}]',
    'Use only ids from the catalog. Do not invent titles, ids or links. If nothing fits, return [].',
    'You may also name matching user documents with {"documentId": "<id>", "reason": "one short sentence"}.',
    '',
    'Catalog:',
    lines,
    ...(docs ? ['', 'User documents:', docs] : []),
  ].join('\n');
}

interface Picked {
  catalogId?: string;
  documentId?: string;
  url?: string;
  reason: string;
}

function readJsonArray(text: string): unknown[] | null {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readPicks(text: string): Picked[] {
  const rows = readJsonArray(text);
  if (!rows) return [];
  const picks: Picked[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    const reason = typeof item.reason === 'string' && item.reason.trim() ? item.reason.trim().slice(0, 240) : 'Suggested by the local model.';
    const catalogId = typeof item.id === 'string' ? item.id.trim() : typeof item.catalogId === 'string' ? item.catalogId.trim() : undefined;
    const documentId = typeof item.documentId === 'string' ? item.documentId.trim() : undefined;
    const url = typeof item.url === 'string' ? item.url.trim() : typeof item.link === 'string' ? item.link.trim() : undefined;
    picks.push({ ...(catalogId ? { catalogId } : {}), ...(documentId ? { documentId } : {}), ...(url ? { url } : {}), reason });
  }
  return picks;
}

function validatePicks(
  picks: Picked[],
  catalog: ExamSource[],
  userDocs: UserDocument[],
): { accepted: ExamSourceSuggestion[]; rejectedUrls: string[] } {
  const accepted: ExamSourceSuggestion[] = [];
  const rejectedUrls: string[] = [];
  const seen = new Set<string>();
  for (const pick of picks) {
    if (pick.url) {
      const byUrl = sourceForUrl(pick.url, catalog);
      if (!byUrl) {
        rejectedUrls.push(normalizeSourceUrl(pick.url) ?? pick.url);
        continue;
      }
      if (pick.catalogId && pick.catalogId !== byUrl.id) continue;
      if (!seen.has(`catalog-${byUrl.id}`)) {
        seen.add(`catalog-${byUrl.id}`);
        accepted.push(catalogSuggestion(byUrl, pick.reason));
      }
      continue;
    }
    if (pick.catalogId) {
      const source = catalog.find((entry) => entry.id === pick.catalogId);
      if (!source) continue;
      if (!seen.has(`catalog-${source.id}`)) {
        seen.add(`catalog-${source.id}`);
        accepted.push(catalogSuggestion(source, pick.reason));
      }
      continue;
    }
    if (pick.documentId) {
      const doc = userDocs.find((entry) => entry.id === pick.documentId);
      if (!doc) continue;
      const made = userDocumentSuggestions(doc.title, [doc], 1)[0];
      const fallback: ExamSourceSuggestion = {
        id: `doc-${doc.id}`,
        kind: 'user-document',
        title: doc.title,
        organization: doc.projectName,
        citation: `Your imported document: ${doc.title} (project: ${doc.projectName})`,
        reason: pick.reason,
        verified: true,
        projectId: doc.projectId,
      };
      if (!seen.has(`doc-${doc.id}`)) {
        seen.add(`doc-${doc.id}`);
        accepted.push(made ? { ...made, reason: pick.reason } : fallback);
      }
    }
  }
  return { accepted, rejectedUrls };
}

/**
 * Suggests sources for a topic. With a model, the model picks from the catalog and the person's documents; every URL is
 * checked against the catalog, so a made-up link is refused. Without a model (or when the model fails or returns
 * nothing usable), falls back to catalog matches and matching user documents with an honest message.
 */
export async function suggestExamSources(input: SuggestSourcesInput): Promise<SuggestSourcesResult> {
  const catalog = input.catalog ?? EXAM_SOURCES;
  const topic = (input.topic ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const level = input.level ?? 'general';
  const docs = input.userDocuments ?? [];
  const catalogMatches = sourcesForTopic(topic, catalog);
  const docMatches = userDocumentSuggestions(topic, docs);
  if (!topic) {
    return {
      topic, suggestions: [], catalogMatches: [], rejectedUrls: [], usedModel: false, fallbackUsed: true,
      message: 'Type an exam or topic first.',
    };
  }
  const fallback = (message: string): SuggestSourcesResult => {
    const suggestions = [
      ...docMatches,
      ...catalogMatches.slice(0, MAX_SUGGESTIONS).map((source) => catalogSuggestion(source, 'Matches words in your topic from the hand-checked source list.')),
    ].slice(0, MAX_SUGGESTIONS);
    return { topic, suggestions, catalogMatches, rejectedUrls: [], usedModel: false, fallbackUsed: true, message };
  };
  if (!input.model) return fallback(NO_MODEL_MESSAGE);

  let reply = '';
  try {
    reply = await input.model(
      'You help a student find legally accessible study sources. You only choose from the catalog given. You never invent URLs. Reply with JSON only.',
      buildPrompt({ topic, level, catalog, userDocs: docs }),
    );
  } catch (error: any) {
    return fallback(`The AI suggestion could not run (${String(error?.message || error).slice(0, 140)}). Showing matches from the open source list and your own imported documents instead.`);
  }
  const picks = readPicks(reply);
  if (!picks.length) {
    return fallback('The AI did not pick a source from the open list. Showing matches from the open source list and your own imported documents instead.');
  }
  const { accepted, rejectedUrls } = validatePicks(picks, catalog, docs);
  if (!accepted.length) {
    const rejectedNote = rejectedUrls.length
      ? ` It named ${rejectedUrls.length} link${rejectedUrls.length === 1 ? '' : 's'} that ${rejectedUrls.length === 1 ? 'is' : 'are'} not in the verified open list, so ${rejectedUrls.length === 1 ? 'it was' : 'they were'} refused.`
      : '';
    const result = fallback(`The AI did not suggest a listed source.${rejectedNote} Showing matches from the open source list and your own imported documents instead.`);
    return { ...result, rejectedUrls };
  }
  const suggestions = [...docMatches.filter((doc) => !accepted.some((a) => a.id === doc.id)), ...accepted].slice(0, MAX_SUGGESTIONS);
  const rejectedNote = rejectedUrls.length
    ? ` Refused ${rejectedUrls.length} link${rejectedUrls.length === 1 ? '' : 's'} not in the verified open list.`
    : '';
  return {
    topic, suggestions, catalogMatches, rejectedUrls, usedModel: true, fallbackUsed: false,
    message: `Suggested by your local model from the verified open list and your documents.${rejectedNote} ${VERIFY_SUGGESTION_NOTE}`,
  };
}
