/** Starter protocols for the three Hypothesis Lab families. The person edits every field before locking. */
import type { ProtocolDraft, ProtocolTemplate } from './types';

const COMMON = {
  title: '',
  hypothesis: '',
  prediction: '',
  population: '',
  timePeriod: '',
  dataSources: '',
  baseline: 'naive' as const,
  successCriteria: '',
};

export const PROTOCOL_TEMPLATES: ProtocolTemplate[] = [
  {
    id: 'term-spread',
    kind: 'trading',
    title: 'Term spread and future index returns',
    draft: {
      ...COMMON,
      title: 'Term spread and future index returns',
      kind: 'trading',
      hypothesis: 'A wider difference between long and short government bond yields predicts a higher broad-index return over the next month.',
      prediction: 'When the term spread is above its middle value, next-month index return is higher than the naive forecast and above buy-and-hold after costs.',
      population: 'Broad US equity index, monthly observations.',
      timePeriod: '1990 to today, split by time.',
      dataSources: 'User-owned CSV of monthly yields and index levels. State the source, license and release date.',
      baseline: 'naive',
      successCriteria: 'Out-of-sample RMSE beats the naive forecast, directional accuracy is above 55%, and paper net return beats buy-and-hold by at least 1% a year after costs.',
    },
  },
  {
    id: 'momentum',
    kind: 'trading',
    title: 'Momentum persists out of sample',
    draft: {
      ...COMMON,
      title: 'Momentum persists out of sample',
      kind: 'trading',
      hypothesis: 'Past three-month return has the same sign as the next-month return for a broad index.',
      prediction: 'A paper long-only momentum signal has a higher Sharpe ratio than buy-and-hold out of sample, after turnover costs and slippage.',
      population: 'Broad index or large-cap basket, monthly observations.',
      timePeriod: 'At least ten years, evaluated with walk-forward retraining.',
      dataSources: 'User-owned CSV of prices or returns with dates. State the source, license and revision.',
      baseline: 'moving_average',
      successCriteria: 'Holdout directional accuracy above 52%, net return beats buy-and-hold, and the result survives doubled costs.',
    },
  },
  {
    id: 'inflation-labour',
    kind: 'macro',
    title: 'Inflation and labour market pressure',
    draft: {
      ...COMMON,
      title: 'Inflation and labour market pressure',
      kind: 'macro',
      hypothesis: 'Low unemployment with rising average hourly earnings predicts higher core inflation two quarters later.',
      prediction: 'A ridge model using only data released before the forecast date beats a naive forecast of core inflation out of sample.',
      population: 'US monthly macro series: unemployment, earnings, core CPI.',
      timePeriod: '1995 to today, using each release date as the as-of date.',
      dataSources: 'User-owned CSV from a public statistical agency. Include the release date and revision for every row.',
      baseline: 'ridge',
      successCriteria: 'Holdout RMSE beats the naive forecast and at least two thirds of residuals fall inside the 80% prediction interval.',
    },
  },
  {
    id: 'used-car-valuation',
    kind: 'valuation',
    title: 'Used car prices from features',
    draft: {
      ...COMMON,
      title: 'Used car prices from features',
      kind: 'valuation',
      hypothesis: 'Age, mileage, trim and region explain most of the asking price of a used car.',
      prediction: 'A ridge model with 80% prediction intervals has a holdout MAPE under 15% and interval coverage near 80%.',
      population: 'Used compact cars listed in one country over the last 90 days.',
      timePeriod: 'Last 90 days, listed or transaction date in the file.',
      dataSources: 'User-owned CSV or XLSX export converted to CSV. State the source, license and snapshot date.',
      baseline: 'ridge',
      successCriteria: 'Holdout MAE and MAPE below the naive baseline, and interval coverage between 70% and 90%.',
    },
  },
];

export const templateFor = (id: string): ProtocolTemplate | undefined => PROTOCOL_TEMPLATES.find((item) => item.id === id);

export function blankDraft(kind: ProtocolDraft['kind'] = 'trading'): ProtocolDraft {
  return { ...COMMON, kind, title: '', hypothesis: '', prediction: '', population: '', timePeriod: '', dataSources: '', successCriteria: '' };
}

export const KIND_LABELS: Record<ProtocolDraft['kind'], string> = {
  trading: 'Markets and trading (paper only)',
  macro: 'Macroeconomics',
  valuation: 'Valuation',
};

export const BASELINE_LABELS: Record<ProtocolDraft['baseline'], string> = {
  naive: 'Naive forecast',
  moving_average: 'Moving average',
  linear: 'Linear regression',
  ridge: 'Ridge regression',
  logistic: 'Logistic (yes or no event)',
};
