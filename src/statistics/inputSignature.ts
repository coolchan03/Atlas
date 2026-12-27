/** A stable signature of everything that changes a regression result, used to hide stale output and exports. */
import type { HoldoutMode, MissingPolicy } from './types';

export interface StatisticsInputState {
  dataText: string;
  target: string | null;
  predictors: string[];
  includeIntercept: boolean;
  missingPolicy: MissingPolicy;
  robust: boolean;
  confidence: number;
  foldsText: string;
  holdoutText: string;
  holdoutMode: HoldoutMode;
}

/** Two runs with the same signature use the same data and analysis settings. Pure. */
export function statisticsInputSignature(input: StatisticsInputState): string {
  return JSON.stringify({
    data: input.dataText.replace(/\r\n?/g, '\n').trim(),
    target: input.target ?? '',
    predictors: [...input.predictors],
    includeIntercept: input.includeIntercept,
    missingPolicy: input.missingPolicy,
    robust: input.robust,
    confidence: input.confidence,
    folds: input.foldsText.trim(),
    holdout: input.holdoutText.trim(),
    holdoutMode: input.holdoutMode,
  });
}
