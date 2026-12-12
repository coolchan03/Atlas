import { readLongRunCopies } from './encryptedStorage';
import type { LongJob } from './types';
import { parseRecord } from '../utils/parseRecord';

export const LONG_RUN_STORAGE_KEY = 'atlas-long-runs';
let readLive: () => LongJob[] = () => [];
export function registerLongRunReader(reader: () => LongJob[]): void { readLive = reader; }

/** Do not initialize or hydrate the store just to check whether a PIN can be applied. */
export async function assertNoLongRunCopies(id: string, kind: 'chat' | 'project'): Promise<void> {
  const matches = (j: LongJob) => kind === 'chat' ? j.conversationId === id : j.sourceProjectIds?.includes(id);
  const saved = await readLongRunCopies(LONG_RUN_STORAGE_KEY);
  const persisted = saved.flatMap(value => parseRecord(value, 'Saved Long Run records')?.state?.jobs ?? []);
  if (readLive().some(matches) || persisted.some(matches)) {
    throw new Error('Long Run keeps separate task records and may have exported reports. Remove the associated Long Run and secure any exported reports before applying PIN protection.');
  }
}
