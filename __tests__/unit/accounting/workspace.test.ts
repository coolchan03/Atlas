import { addCompany, addLedgerAccount, loadAccounting, rememberRules, scopeFor, useAccounting } from '../../../src/accounting/workspace';
import { accountant } from '../../../src/workflows/accountant';
import { advance, answer, newRun } from '../../../src/workflows/engine';

const mockVault = new Map<string, string>();
jest.mock('../../../src/accounting/vault', () => ({
  readVault: async (key: string) => mockVault.get(key) ?? null,
  writeVault: async (key: string, value: string) => { mockVault.set(key, value); },
  removeVault: async (key: string) => { mockVault.delete(key); },
}));
beforeEach(async () => {
  mockVault.clear();
  useAccounting.setState({ companies: [], status: 'idle' });
  await loadAccounting();
});
test('keeps company and account categorization rules isolated, including after hydration', async () => {
  const a = await addCompany('Company A'), b = await addCompany('Company B');
  const first = await addLedgerAccount(a, { name: 'Checking', type: 'BANK', commodity: 'USD' });
  const second = await addLedgerAccount(a, { name: 'Savings', type: 'BANK', commodity: 'USD' });
  const third = await addLedgerAccount(b, { name: 'Checking', type: 'BANK', commodity: 'USD' });
  await rememberRules(scopeFor(a, first).scope, { store: 'Software' });
  expect(scopeFor(a, first).rules).toEqual({ store: 'Software' });
  expect(scopeFor(a, second).rules).toEqual({});
  expect(scopeFor(b, third).rules).toEqual({});
  expect(() => scopeFor(b, first)).toThrow('belonging');
  useAccounting.setState({ companies: [], status: 'idle' });
  await loadAccounting();
  expect(scopeFor(a, first).rules).toEqual({ store: 'Software' });
});
test('scoped statement jobs require review of new suggestions rather than accepting AI confidence', async () => {
  const c = await addCompany('Test company');
  const a = await addLedgerAccount(c, { name: 'Checking', type: 'BANK', commodity: 'USD' });
  const scoped = scopeFor(c, a);
  const ask = jest.fn(async () => '[{"n":1,"category":"Software","sure":true}]');
  const run = await advance(accountant, newRun(accountant, 'test', { text: 'Beginning balance 100.00\n01/02 STORE -10.00\nEnding balance 90.00', year: 2026, ...scoped }), { ask });
  expect(run.waiting?.kind).toBe('ask');
  expect(run.waiting?.questions).toHaveLength(1);
  expect(() => answer(accountant, run, { answers: {}, deps: { ask } })).toThrow('Confirm every');
  const next = await answer(accountant, run, { answers: { '0': 'Software' }, deps: { ask } });
  expect(next.waiting?.kind).toBe('confirm');
  expect(next.ctx.taughtRules).toEqual({ store: 'Software' });
  expect(scopeFor(c, a).rules).toEqual({});
});
