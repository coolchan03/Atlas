/** Removing a text model: engine release, file deletion and download-record reconciliation (audit finding 24). */
import { removeTextModel, type TextModelRemovalDeps } from '../../../src/screens/myModelsDeletion';

function setup(overrides: Partial<TextModelRemovalDeps> = {}) {
  const state = { appModels: ['m1'] as string[], diskModels: ['m1'] as string[], records: ['text:m1'] as string[], loaded: false };
  const calls: string[] = [];
  const deps: TextModelRemovalDeps = {
    inUse: jest.fn((id) => state.loaded && state.appModels.includes(id)),
    unload: jest.fn(async () => { calls.push('unload'); state.loaded = false; }),
    stillLoaded: jest.fn((id) => state.loaded && state.appModels.includes(id)),
    stillSaved: jest.fn(async (id) => state.diskModels.includes(id)),
    removeModel: jest.fn(async (id) => {
      calls.push('removeModel');
      if (!state.diskModels.includes(id)) throw new Error('Model not found');
      state.diskModels = state.diskModels.filter((x) => x !== id);
    }),
    removeDownloadRecord: jest.fn(async (id) => {
      calls.push('removeRecord');
      state.records = state.records.filter((r) => r !== `text:${id}`);
      state.diskModels = state.diskModels.filter((x) => x !== id);
      state.appModels = state.appModels.filter((x) => x !== id);
    }),
    downloadRecordIds: jest.fn(async () => [...state.records]),
    reconcileDownloadRecord: jest.fn(async (id) => {
      calls.push('reconcile');
      state.records = state.records.filter((r) => r !== `text:${id}`);
    }),
    forgetFromApp: jest.fn((id) => { state.appModels = state.appModels.filter((x) => x !== id); }),
    recordId: (id) => `text:${id}`,
    ...overrides,
  };
  return { state, calls, deps };
}

it('does not delete a model when the engine fails to unload', async () => {
  const { state, deps } = setup({ unload: jest.fn(async () => { throw new Error('engine busy'); }) });
  state.loaded = true;
  await expect(removeTextModel('m1', deps)).rejects.toThrow('engine busy');
  expect(deps.removeModel).not.toHaveBeenCalled();
  expect(deps.removeDownloadRecord).not.toHaveBeenCalled();
  expect(state.appModels).toEqual(['m1']);
  expect(state.diskModels).toEqual(['m1']);
});

it('does not delete while the model still reports loaded after unload', async () => {
  const base = setup();
  base.state.loaded = true;
  const deps = { ...base.deps, stillLoaded: jest.fn(() => true) };
  await expect(removeTextModel('m1', deps)).rejects.toThrow(/still loaded/i);
  expect(deps.removeModel).not.toHaveBeenCalled();
  expect(deps.removeDownloadRecord).not.toHaveBeenCalled();
  expect(base.calls).toEqual(['unload']);
});

it('unloads before removing, then clears the model and its download record', async () => {
  const { state, calls, deps } = setup();
  state.loaded = true;
  const result = await removeTextModel('m1', deps);
  expect(result).toEqual({ reconciled: false });
  expect(calls[0]).toBe('unload');
  expect(calls[1]).toBe('removeRecord');
  expect(state.loaded).toBe(false);
  expect(state.diskModels).toEqual([]);
  expect(state.appModels).toEqual([]);
  expect(state.records).toEqual([]);
});

it('finishes a deletion that the download service swallowed, then reconciles a stale record', async () => {
  const base = setup();
  const deps = {
    ...base.deps,
    // The service resolved without deleting anything and left a download record behind.
    removeDownloadRecord: jest.fn(async (id: string) => {
      base.calls.push('removeRecord');
      if (base.calls.filter((c) => c === 'removeRecord').length < 3) throw new Error('download service unavailable');
      base.state.records = base.state.records.filter((r) => r !== `text:${id}`);
    }),
  };
  const result = await removeTextModel('m1', deps);
  expect(result).toEqual({ reconciled: true });
  expect(deps.removeModel).toHaveBeenCalledWith('m1');
  expect(base.state.diskModels).toEqual([]);
  expect(base.state.records).toEqual([]);
  // A restart reads the saved model list; the removed model is not in it and no record can restore it.
  const restartedModels = [...base.state.diskModels];
  expect(restartedModels).not.toContain('m1');
});

it('reconciles a record left behind after the files are gone', async () => {
  const base = setup();
  let attempts = 0;
  const deps = {
    ...base.deps,
    removeDownloadRecord: jest.fn(async (id: string) => {
      attempts += 1;
      base.state.diskModels = base.state.diskModels.filter((x) => x !== id);
      base.state.appModels = base.state.appModels.filter((x) => x !== id);
      if (attempts === 1) throw new Error('record removal failed');
      base.state.records = base.state.records.filter((r) => r !== `text:${id}`);
    }),
  };
  const result = await removeTextModel('m1', deps);
  expect(result).toEqual({ reconciled: true });
  expect(deps.removeModel).not.toHaveBeenCalled();
  expect(base.state.records).toEqual([]);
  expect(base.state.appModels).toEqual([]);
});

it('keeps the model row when file deletion fails', async () => {
  const base = setup();
  const deps = {
    ...base.deps,
    removeDownloadRecord: jest.fn(async () => { throw new Error('record removal failed'); }),
    removeModel: jest.fn(async () => { throw new Error('EACCES: read-only folder'); }),
  };
  await expect(removeTextModel('m1', deps)).rejects.toThrow('EACCES');
  expect(deps.forgetFromApp).not.toHaveBeenCalled();
  expect(base.state.appModels).toEqual(['m1']);
  expect(base.state.diskModels).toEqual(['m1']);
});

it('fails when a download record is still present after reconciliation', async () => {
  const base = setup();
  const deps = {
    ...base.deps,
    removeDownloadRecord: jest.fn(async () => { throw new Error('service refuses'); }),
    reconcileDownloadRecord: jest.fn(async () => undefined),
  };
  await expect(removeTextModel('m1', deps)).rejects.toThrow(/download record is still present/i);
});
