/**
 * Replication runs, plan only: turns a study's stated design into an ordered replication plan and lists what the
 * plan still needs from the person. Pure. It runs nothing and fetches nothing.
 */
export interface StudyDesign {
  question: string;
  design?: string;
  sampleSize?: number;
  measures: string[];
  analysis?: string;
  preregistered?: boolean;
}

export interface ReplicationPlan { steps: string[]; needs: string[]; executes: false }

export function planReplication(study: StudyDesign): ReplicationPlan {
  const needs: string[] = [];
  if (!study.question.trim()) needs.push('The question the original study answered.');
  if (!study.design?.trim()) needs.push('The study design (for example, randomised, cohort, survey).');
  if (!study.sampleSize || study.sampleSize <= 0) needs.push('The original sample size, to plan a comparable one.');
  if (study.measures.length === 0) needs.push('The measures the original study used.');
  if (!study.analysis?.trim()) needs.push('The analysis method, so the replication can match it.');

  const steps = [
    `Restate the question exactly as the original paper asks it: ${study.question.trim() || '(missing)'}.`,
    `Match the design: ${study.design?.trim() || '(missing)'}.`,
    study.sampleSize ? `Plan a sample of at least ${study.sampleSize} and state the power target.` : 'Set the sample size once the original is known.',
    `Use the same measures: ${study.measures.join('; ') || '(missing)'}.`,
    `Fix the analysis before collecting data: ${study.analysis?.trim() || '(missing)'}.`,
    study.preregistered ? 'Record the plan in the same registry the original used.' : 'Write the plan down and date it before any data is collected.',
    'Report every deviation from the original, including ones that help the result.',
  ];
  return { steps, needs, executes: false };
}
