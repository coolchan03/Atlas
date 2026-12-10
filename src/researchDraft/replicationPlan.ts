/**
 * Replication run plan: for a paper with released code, lists the steps to
 * reproduce it and each reported number with the table it came from.
 * Nothing is executed here. The plan is text the user reviews before any run.
 */

export interface ReportedNumber {
  id: string;
  /** What the number measures, e.g. "top-1 accuracy, ImageNet val". */
  label: string;
  /** The value as printed in the paper, e.g. "76.4 ± 0.3". */
  value: string;
  /** Table the number is printed in, e.g. "Table 2". Omit if the paper does not say. */
  sourceTable?: string;
  sourcePage?: number;
}

export interface PaperForReplication {
  title: string;
  codeUrl: string;
  reportedNumbers: ReportedNumber[];
}

export interface ComparisonTarget {
  id: string;
  label: string;
  reportedValue: string;
  /** Where the number is printed. Reads "no source table given" when unknown. */
  source: string;
  /** "ready" when a source table is known, "missing-source" when it is not. */
  status: 'ready' | 'missing-source';
}

export interface ReplicationPlan {
  title: string;
  codeUrl: string;
  steps: string[];
  comparisons: ComparisonTarget[];
  /** Always false. This module plans a run and never performs one. */
  executed: false;
}

const STEPS = [
  'Record the code URL and pin the exact commit or release the paper cites.',
  'Read the README and dependency files. Note the hardware, framework versions and data the paper states.',
  'Find the entry point that produces each table listed in the comparisons below.',
  'Obtain the datasets and checkpoints the paper names, and record their versions and checksums.',
  'Fix the random seeds and the number of runs the paper reports, so the run count matches.',
  'Run each entry point that produces a listed table. Keep the raw output and logs.',
  'Before comparing, set the tolerance for each number. Use the spread the paper reports, or state a fixed one.',
  'Compare each reproduced number with its reported value and mark it match, outside tolerance, or not produced.',
  'Write the result for each number, with the table it came from and any setting that differed.',
];

export function buildReplicationPlan(paper: PaperForReplication): ReplicationPlan {
  const comparisons: ComparisonTarget[] = paper.reportedNumbers.map((n) => {
    const table = n.sourceTable?.trim();
    const page = n.sourcePage !== undefined ? `, p. ${n.sourcePage}` : '';
    return {
      id: n.id,
      label: n.label,
      reportedValue: n.value,
      source: table ? `${table}${page}` : 'no source table given',
      status: table ? 'ready' : 'missing-source',
    };
  });

  return {
    title: paper.title,
    codeUrl: paper.codeUrl,
    steps: [...STEPS],
    comparisons,
    executed: false,
  };
}
