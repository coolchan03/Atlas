/** In-memory handoff from Statistics to Hypothesis Lab so a table is not retyped. */
export interface StatisticsHandoff {
  dataText: string;
  fileName: string;
}

let pending: StatisticsHandoff | null = null;

export function setStatisticsHandoff(dataText: string, fileName = 'statistics.csv'): void {
  pending = { dataText, fileName };
}

export function peekStatisticsHandoff(): StatisticsHandoff | null {
  return pending ? { ...pending } : null;
}

export function takeStatisticsHandoff(): StatisticsHandoff | null {
  const current = pending;
  pending = null;
  return current;
}

export function clearStatisticsHandoff(): void {
  pending = null;
}
