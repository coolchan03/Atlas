/** Opens the current Hypothesis dataset in the Statistics screen without retyping the table. */
import { datasetToCsv } from './dataset';
import type { ParsedDataset } from './types';

export function openDatasetInStatistics(navigation: { navigate: (name: string, params?: object) => void }, dataset: ParsedDataset | null): boolean {
  if (!dataset) return false;
  navigation.navigate('Statistics', { dataText: datasetToCsv(dataset) });
  return true;
}
