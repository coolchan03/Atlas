import { logIgnored } from '../utils/logIgnored';
import type { GenerationMeta } from '../types';
import { projectStoreRef } from '../stores/storeRefs';
import { passageForSource } from '../services/rag/turnSources';
import { auditClaims } from './claimAudit';

/** Audit metadata at the persistence boundary without introducing a store import cycle. */
export function auditProjectReply(projectId: string | undefined, answer: string, meta?: GenerationMeta): GenerationMeta | undefined {
  try {
    if (projectId && answer && meta && projectStoreRef().getState().getProject(projectId)?.verifiedAnswers) {
      return { ...meta, sourceAudit: sourceAudit(answer, (meta.sources ?? []).map(passageForSource)) };
    }
  } catch (skippedError) { /* A citation check must never prevent saving the answer. */ logIgnored('sourceAudit.ts line 12')(skippedError); }
  return meta;
}

/** Check citation numbers and, when supplied, screen cited passages for unsupported claims. */
export function sourceAudit(answer: string, sources: number | string[]): string {
  const sourceCount = typeof sources === 'number' ? sources : sources.length;
  if (sourceCount < 1) return 'No project evidence was supplied. Treat the answer as unverified.';
  const citations = Array.from(answer.matchAll(/\[(\d+)\]/g), m => Number(m[1]));
  if (!citations.length) return 'No numbered source citations. Treat factual claims as unverified.';
  const invalid = [...new Set(citations.filter(n => n < 1 || n > sourceCount))];
  if (invalid.length) return `Invalid source references: ${invalid.join(', ')}. Review this answer.`;
  const paragraphs = answer.split(/\n\s*\n/).filter(p => p.trim().length >= 16);
  if (typeof sources !== 'number') return auditClaims(paragraphs, sources);
  const uncited = paragraphs.filter(p => p.trim().length >= 30 && !/\[\d+\]/.test(p)).length;
  return uncited
    ? `${uncited} substantial paragraph(s) have no citation. Check the evidence before relying on the answer.`
    : 'Citation numbers match available excerpts. Factual support still needs review.';
}
