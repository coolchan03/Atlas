import { create } from 'zustand';
import { parseBusinessData, serializeBusinessData, emptyBusinessData, type BusinessData } from './businessData';
import { readVault, writeVault } from './vault';

/**
 * Owns the planning-data record for each company. Screens read the cache and dispatch changes through
 * updateBusinessData, which serializes writes and validates the complete next record before it reaches storage.
 */
interface State { byCompany: Record<string, BusinessData> }
const useCache = create<State>(() => ({ byCompany: {} }));
const keyFor = (companyId: string) => `business-${companyId}`;
let queue: Promise<unknown> = Promise.resolve();
const serial = <T,>(work: () => Promise<T>): Promise<T> => {
  const result = queue.then(work);
  queue = result.catch(() => undefined);
  return result;
};

export function useBusinessData(companyId: string): BusinessData {
  return useCache(state => state.byCompany[companyId]) ?? emptyBusinessData();
}

export function loadBusinessData(companyId: string): Promise<BusinessData> {
  return serial(async () => {
    const data = parseBusinessData(await readVault(keyFor(companyId)));
    useCache.setState(state => ({ byCompany: { ...state.byCompany, [companyId]: data } }));
    return data;
  });
}

export function updateBusinessData(companyId: string, change: (current: BusinessData) => BusinessData): Promise<BusinessData> {
  return serial(async () => {
    const current = parseBusinessData(await readVault(keyFor(companyId)));
    const next = change(current);
    await writeVault(keyFor(companyId), serializeBusinessData(next));
    useCache.setState(state => ({ byCompany: { ...state.byCompany, [companyId]: next } }));
    return next;
  });
}
