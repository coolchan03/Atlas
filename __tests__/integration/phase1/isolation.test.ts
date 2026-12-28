/**
 * Phase 1 failure paths: planning data for two companies stays in separate records and
 * caches. Unique values in one company never appear in the other.
 */
const mockVault = new Map<string, string>();
jest.mock('../../../src/accounting/vault', () => ({
  readVault: async (key: string) => mockVault.get(key) ?? null,
  writeVault: async (key: string, value: string) => { mockVault.set(key, value); },
  removeVault: async (key: string) => { mockVault.delete(key); },
}));

import { renderHook } from '@testing-library/react-native';
import { loadBusinessData, updateBusinessData, useBusinessData } from '../../../src/accounting/businessStore';

it('keeps each company planning record and cache entry apart', async () => {
  mockVault.clear();
  await updateBusinessData('company-alpha', (data) => ({
    ...data,
    prices: { ALPHA_ONLY_TICKER: [{ date: '2026-01-02', price: '111.25' }] },
  }));
  await updateBusinessData('company-beta', (data) => ({
    ...data,
    prices: { BETA_ONLY_TICKER: [{ date: '2026-01-03', price: '222.50' }] },
  }));

  const alpha = await loadBusinessData('company-alpha');
  const beta = await loadBusinessData('company-beta');
  expect(alpha.prices).toEqual({ ALPHA_ONLY_TICKER: [{ date: '2026-01-02', price: '111.25' }] });
  expect(beta.prices).toEqual({ BETA_ONLY_TICKER: [{ date: '2026-01-03', price: '222.50' }] });
  expect(JSON.stringify(alpha)).not.toContain('BETA_ONLY_TICKER');
  expect(JSON.stringify(beta)).not.toContain('ALPHA_ONLY_TICKER');
  const alphaHook = renderHook(() => useBusinessData('company-alpha'));
  const betaHook = renderHook(() => useBusinessData('company-beta'));
  expect(alphaHook.result.current.prices).toEqual(alpha.prices);
  expect(betaHook.result.current.prices).toEqual(beta.prices);
  expect([...mockVault.keys()].sort()).toEqual(['business-company-alpha', 'business-company-beta']);

  // A later write to one company leaves the other record untouched.
  await updateBusinessData('company-alpha', (data) => ({ ...data, prices: {} }));
  expect(await loadBusinessData('company-beta')).toEqual(beta);
});
