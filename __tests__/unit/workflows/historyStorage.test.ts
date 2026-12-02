import { createWorkflowStorage } from '../../../src/workflows/historyStorage';

const LEGACY = JSON.stringify({ state: { runs: [{ workflowId: 'accountant', ctx: { scope: { companyId: 'a' }, text: 'private statement' } }], rules: {} }, version: 0 });
function fixture(initial: string | null = LEGACY) {
  let plain = initial, encrypted: string | null = null;
  const deps = {
    canEncrypt: jest.fn(() => true),
    exists: jest.fn(async () => encrypted !== null),
    read: jest.fn(async () => encrypted),
    write: jest.fn(async (value: string) => { encrypted = value; }),
    remove: jest.fn(async () => { encrypted = null; }),
    legacy: {
      getItem: jest.fn(async (_name: string) => plain),
      setItem: jest.fn(async (_name: string, value: string) => { plain = value; }),
      removeItem: jest.fn(async (_name: string) => { plain = null; }),
    },
  };
  return { deps, storage: createWorkflowStorage(deps), copies: () => ({ plain, encrypted }) };
}
test('migrates and reads back history before deleting the plaintext copy', async () => {
  const f = fixture();
  expect(await f.storage.getItem('history')).toBe(LEGACY);
  expect(f.copies()).toEqual({ plain: null, encrypted: LEGACY });
  expect(await createWorkflowStorage(f.deps).getItem('history')).toBe(LEGACY);
});
test('preserves legacy data when authenticated read-back fails', async () => {
  const f = fixture();
  f.deps.read.mockResolvedValue(null);
  await expect(f.storage.getItem('history')).rejects.toThrow('verified');
  expect(f.copies().plain).toBe(LEGACY);
  await f.storage.setItem('history', LEGACY);
  await expect(f.storage.flush()).rejects.toThrow();
  expect(f.deps.legacy.removeItem).not.toHaveBeenCalled();
});
test('fails closed without encryption when legacy statements are scoped', async () => {
  const f = fixture();
  f.deps.canEncrypt.mockReturnValue(false);
  await expect(f.storage.getItem('history')).rejects.toThrow('safely');
  expect(f.copies().plain).toBe(LEGACY);
});
test('blocks divergent legacy and encrypted copies rather than dropping either', async () => {
  const f = fixture();
  const other = LEGACY.replace('private statement', 'other statement');
  await f.deps.write(other);
  await expect(f.storage.getItem('history')).rejects.toThrow('Two different');
  expect(f.copies()).toEqual({ plain: LEGACY, encrypted: other });
});
test('serializes writes and does not fall back to plaintext on encryption failure', async () => {
  const f = fixture(null);
  await f.storage.getItem('history');
  await f.storage.setItem('history', LEGACY);
  f.deps.write.mockRejectedValueOnce(new Error('disk failed'));
  await f.storage.setItem('history', LEGACY.replace('private statement', 'new'));
  await expect(f.storage.flush()).rejects.toThrow('disk failed');
  expect(f.copies()).toEqual({ plain: null, encrypted: LEGACY });
});
