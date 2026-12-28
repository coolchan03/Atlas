/**
 * Audit 08: a failed accounting-rules save is reported separately on the completed statement, and retrying saves only
 * the rules. The statement and its AI categorisation are never run again.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

const mockAskModel = jest.fn();
const mockAskShaped = jest.fn();
const mockRememberRules = jest.fn();
const mockLoadAccounting = jest.fn(async () => undefined);
const mockScope = { companyId: 'co-1', accountId: 'acct-1', companyName: 'Acme', accountName: 'Checking', commodity: 'CURRENCY:USD' };
const mockVaultMemory = new Map<string, string>();

jest.mock('../../../src/study/engine', () => ({
  askModel: (...args: unknown[]) => mockAskModel(...args),
  askShaped: (...args: unknown[]) => mockAskShaped(...args),
}));
jest.mock('../../../src/accounting/workspace', () => ({
  rememberRules: (...args: unknown[]) => mockRememberRules(...args),
  loadAccounting: () => mockLoadAccounting(),
  scopeFor: () => ({ scope: mockScope, rules: {} }),
}));
jest.mock('../../../src/accounting/vault', () => ({
  accountingAvailable: () => true,
  vaultExists: async (key: string) => mockVaultMemory.has(key),
  readVault: async (key: string) => mockVaultMemory.get(key) ?? null,
  writeVault: async (key: string, value: string) => { mockVaultMemory.set(key, value); },
  removeVault: async (key: string) => { mockVaultMemory.delete(key); },
}));

const STATEMENT = `Beginning balance 1,000.00
01/03 PAYROLL ACME INC 2,500.00 3,500.00
01/05 GROCERY OUTLET #12 -86.40 3,413.60
01/07 QWERTY HOLDINGS LLC -45.10 3,368.50
01/09 AMAZON MKTPLACE -29.99 3,338.51
Ending balance 3,338.51`;

it('reports a failed rules save on the done run and retries only the rules save', async () => {
  installNativeBoundary({ fs: true });
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
  mockVaultMemory.clear();
  mockAskModel.mockReset(); mockAskShaped.mockReset(); mockRememberRules.mockReset(); mockLoadAccounting.mockClear();
  const service = require('../../../src/workflows/service');
  service.useWorkflowRuns.setState({ runs: [], rules: {} });
  await service.useWorkflowRuns.persist.rehydrate().catch(() => undefined);
  mockAskShaped.mockResolvedValue('[{"n":1,"category":"Income","sure":true},{"n":2,"category":"Groceries","sure":true},{"n":3,"category":"Fees","sure":true},{"n":4,"category":"Shopping","sure":true}]');

  const asking = await service.beginWorkflow('accountant', STATEMENT, { companyId: 'co-1', accountId: 'acct-1', year: '2026' }).done;
  expect(asking.status).toBe('waiting');
  expect(asking.waiting?.kind).toBe('ask');
  const confirmed = await service.answerRun(asking, { '0': 'Income', '1': 'Groceries', '2': 'Fees', '3': 'Shopping' });
  expect(confirmed.status).toBe('waiting');
  expect(confirmed.waiting?.kind).toBe('confirm');
  expect(mockAskShaped).toHaveBeenCalledTimes(1);

  mockRememberRules.mockRejectedValueOnce(new Error('rules disk down'));
  const completed = await service.approveRun(confirmed);
  expect(completed.status).toBe('done');
  expect(completed.step).toBe(6);
  expect(completed.rulesSaved).toBe(false);
  expect(completed.rulesError).toBe('rules disk down');
  expect(completed.ctx.csv).toContain('PAYROLL ACME INC');
  expect(mockAskShaped).toHaveBeenCalledTimes(1); // the statement was not run again
  expect(mockRememberRules).toHaveBeenCalledTimes(1);
  expect(mockRememberRules).toHaveBeenLastCalledWith(mockScope, expect.objectContaining({ 'payroll acme inc': 'Income' }));

  const storedFailed = service.useWorkflowRuns.getState().runs.find((r: { id: string }) => r.id === completed.id);
  expect(storedFailed.rulesError).toBe('rules disk down');

  mockRememberRules.mockResolvedValueOnce(undefined);
  const retried = await service.retryRulesSave(storedFailed);
  expect(retried.status).toBe('done');
  expect(retried.step).toBe(6);
  expect(retried.rulesSaved).toBe(true);
  expect(retried.rulesError).toBeUndefined();
  expect(retried.ctx.csv).toBe(completed.ctx.csv);
  expect(mockAskShaped).toHaveBeenCalledTimes(1); // retry never reruns the statement
  expect(mockRememberRules).toHaveBeenCalledTimes(2);
  const storedSaved = service.useWorkflowRuns.getState().runs.find((r: { id: string }) => r.id === completed.id);
  expect(storedSaved.rulesSaved).toBe(true);
  expect(storedSaved.rulesError).toBeUndefined();
});
