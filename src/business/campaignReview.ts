/**
 * After-campaign review: compares scheduled time and format with the performance numbers the person enters,
 * then suggests small controlled adjustments. It never promises reach or leads and never invents metrics.
 */

export interface CampaignRowLike {
  id?: string;
  platform: string;
  format: string;
  localTime: string;
  status?: string;
  contentPillar?: string;
  resultsToReview?: string;
}

export interface CampaignMetricInput {
  platform: string;
  format?: string;
  localTime?: string;
  /** Numbers the person read from their own account analytics. Leave a field out when unknown. */
  reach?: number;
  engagement?: number;
  clicks?: number;
  leads?: number;
  replies?: number;
  notes?: string;
}

export interface CampaignReviewRow {
  platform: string;
  format: string;
  localTime: string;
  reach: number | null;
  engagement: number | null;
  clicks: number | null;
  leads: number | null;
  replies: number | null;
  status: 'has-results' | 'no-results';
  adjustment: string;
  reason: string;
}

export interface CampaignReviewResult {
  rows: CampaignReviewRow[];
  summary: string[];
  /** The measure used for the comparison. The person chooses what matters. */
  comparedBy: 'leads' | 'engagement' | 'clicks' | 'reach';
  disclaimer: string;
}

export const CAMPAIGN_REVIEW_DISCLAIMER = 'Suggestions compare only your own entered numbers against the scheduled time and format. They are controlled adjustments to test, not promises of reach, leads or sales. Change one thing at a time and keep your best results.';

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const nonNeg = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

const norm = (v: string): string => clean(v).toLowerCase().replace(/\s+/g, ' ');

type MetricKey = 'leads' | 'engagement' | 'clicks' | 'reach';

/** Finds the best and worst rows by the chosen measure among rows with real entered numbers. */
function bestAndWorst(rows: CampaignReviewRow[], comparedBy: MetricKey): { best?: CampaignReviewRow; worst?: CampaignReviewRow } {
  const scored = rows.filter((r) => r.status === 'has-results' && r[comparedBy] !== null);
  if (!scored.length) return {};
  const sorted = [...scored].sort((a, b) => (Number(b[comparedBy]) - Number(a[comparedBy])));
  return sorted.length >= 2 && sorted[0][comparedBy] !== sorted[sorted.length - 1][comparedBy]
    ? { best: sorted[0], worst: sorted[sorted.length - 1] }
    : { best: sorted[0] };
}

/**
 * Reviews a campaign from scheduled rows and the person's own metrics. Rows without entered numbers are marked
 * "no-results" and get no judgement. A best slot (when two different results exist) gets "repeat it and change one
 * variable"; the weakest gets "test another slot or format for two weeks".
 */
export function reviewCampaign(input: {
  rows: CampaignRowLike[];
  metrics: CampaignMetricInput[];
  comparedBy?: MetricKey;
}): CampaignReviewResult {
  const comparedBy: MetricKey = input.comparedBy && ['leads', 'engagement', 'clicks', 'reach'].includes(input.comparedBy)
    ? input.comparedBy : 'leads';
  const merged: CampaignReviewRow[] = input.rows.map((row, index) => {
    const metric = input.metrics.find((m) =>
      norm(m.platform) === norm(row.platform)
      && (!m.format || norm(m.format) === norm(row.format))
      && (!m.localTime || norm(m.localTime) === norm(row.localTime)))
      ?? input.metrics[index];
    const reach = nonNeg(metric?.reach);
    const engagement = nonNeg(metric?.engagement);
    const clicks = nonNeg(metric?.clicks);
    const leads = nonNeg(metric?.leads);
    const replies = nonNeg(metric?.replies);
    const has = [reach, engagement, clicks, leads, replies].some((v) => v !== null);
    return {
      platform: clean(row.platform), format: clean(row.format), localTime: clean(row.localTime),
      reach, engagement, clicks, leads, replies,
      status: has ? 'has-results' : 'no-results',
      adjustment: has ? 'Keep the slot for now and change one variable next time.' : 'No results entered yet; post as planned or add your numbers.',
      reason: has ? 'Compared with your own entered numbers only.' : 'No numbers entered for this slot.',
    };
  });
  const { best, worst } = bestAndWorst(merged, comparedBy);
  for (const row of merged) {
    if (row === best) {
      row.adjustment = 'Repeat this day, time and format, and change one variable at a time (hook, visual or call to action).';
      row.reason = `Highest ${comparedBy} among your entered results.`;
    } else if (row === worst && best) {
      row.adjustment = 'Test another time or format for two weeks, then compare with your own numbers.';
      row.reason = `Lowest ${comparedBy} among your entered results.`;
    }
  }
  const withResults = merged.filter((r) => r.status === 'has-results');
  const summary: string[] = [
    `${merged.length} scheduled slot${merged.length === 1 ? '' : 's'}; ${withResults.length} with numbers entered.`,
    ...(best ? [`Strongest by ${comparedBy}: ${best.platform} ${best.format} at ${best.localTime}.`] : ['Not enough entered numbers to compare slots yet.']),
    ...(worst && best ? [`Weakest by ${comparedBy}: ${worst.platform} ${worst.format} at ${worst.localTime}.`] : []),
    'Next step: change one thing at a time and review again after two weeks. Do not promise reach or leads from one cycle.',
  ];
  return { rows: merged, summary, comparedBy, disclaimer: CAMPAIGN_REVIEW_DISCLAIMER };
}
