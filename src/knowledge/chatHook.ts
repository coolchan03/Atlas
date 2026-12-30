/**
 * Chat meets the experts: when a question belongs to a subject Atlas has an expert for, that expert's cited knowledge is added to
 * the system prompt for that turn, labelled by how far it can be trusted. Questions outside every expert's subject get nothing
 * added, and any failure here is silent: chat must never break because knowledge could not be read.
 */
import { expertContext, listProfiles, routeSubject } from './agents';

export async function expertKnowledgeNote(question: string, options: { sessionOnly?: boolean } = {}): Promise<string> {
  if (options.sessionOnly) return '';
  try {
    if (question.trim().length < 12 || !(await listProfiles()).length) return '';
    const route = await routeSubject(question, { createIfMissing: false });
    if (!route) return '';
    const compact = require('../stores/aboutMeStore').useAboutMe.getState().compactMemory;
    const { text: all, findings } = await expertContext(route.agentId, question, compact ? 2 : 4);
    if (!findings.length) return '';
    const text = compact ? all.split('\n').map((line) => line.slice(0, 220)).join('\n') : all;
    return `\n\nWhat Atlantis has learned that bears on this question (from its ${route.topicId.replace(/-/g, ' ')} expert). Use it when it helps, cite the document and page, say which parts are provisional, and do not claim it beyond what it says:\n${text}`;
  } catch {
    return '';
  }
}
