/**
 * Real-world outcome feedback on a report, after the earlier advisory app's feedback ledger: the person says whether the report worked when
 * they used it. That is the strongest signal a lesson can get, so it credits the playbook lessons the report was written with
 * (ExpeL counters) and is kept as an experience record. Like the app's rule that raw feedback never promotes knowledge, it never
 * changes whether a fact is verified.
 */
import { L, memory, playbook, safely } from './engineShared';

export interface ReportOutcome { topic: string; worked: boolean; note?: string }

/** Records the outcome once per report. Returns false when the report is gone or already has one. */
export function recordReportOutcome(agentId: string, reportId: string, outcome: ReportOutcome): boolean {
  const log = L().get(agentId).reportLog ?? [];
  const report = log.find((r) => r.id === reportId);
  if (!report || report.outcome) return false;
  const { topic } = outcome;
  const note = outcome.note?.trim().slice(0, 600) || undefined;
  safely(() => {
    memory.recordExperience({ subjectId: agentId, topic, attempt: report.q, outcome: outcome.worked ? 'worked in practice' : 'did not work in practice', correction: note });
    if (report.playbookIds?.length) playbook.credit(report.playbookIds, { passed: outcome.worked, reason: note }, agentId);
    if (!outcome.worked && note && note.length >= 20) playbook.add({ subjectId: agentId, topic, kind: 'pitfall', text: `In practice: ${note.slice(0, 280)}`, source: 'outcome' });
  }, undefined);
  L().patch(agentId, { reportLog: log.map((r) => (r.id === reportId ? { ...r, outcome: { worked: outcome.worked, note, at: Date.now() } } : r)) });
  return true;
}
