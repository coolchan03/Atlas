/** Sandbox runtime availability, saved snippets, the playground runner and Stop. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  availablePlaygroundLanguages, getSandboxRuntimeStatus, markSandboxRuntimeReady, resetSandboxRuntimeStatus,
} from '../../../src/services/sandbox/runtimeStatus';
import {
  MAX_SNIPPETS, clearSnippets, deleteSnippet, listSnippets, saveSnippet,
} from '../../../src/services/sandbox/snippets';
import { stopPlayground } from '../../../src/services/sandbox/playgroundRunner';
import { codeSandbox } from '../../../src/services/sandbox/codeSandbox';
import { pythonSandbox } from '../../../src/services/sandbox/pythonSandbox';
import { typescriptCompiler } from '../../../src/services/sandbox/typescriptCompiler';

async function nextRequest(requests: Array<{ id: string } | null>, skipIds: string[] = []): Promise<{ id: string }> {
  for (let i = 0; i < 20; i += 1) {
    const found = requests.find((item): item is { id: string } => item !== null && !skipIds.includes(item.id));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The engine page request did not arrive.');
}

beforeEach(async () => {
  jest.restoreAllMocks();
  await AsyncStorage.clear();
  await resetSandboxRuntimeStatus();
  await clearSnippets();
});

describe('sandbox runtime status', () => {
  it('offers only JavaScript until a downloaded engine has actually run here', async () => {
    expect(await getSandboxRuntimeStatus()).toEqual({ javascript: true, python: false, typescript: false });
    expect(availablePlaygroundLanguages({ javascript: true, python: false, typescript: false }).map((l) => l.id)).toEqual(['javascript', 'r', 'ruby', 'lua', 'sql']);
    await markSandboxRuntimeReady('python');
    expect(await getSandboxRuntimeStatus()).toEqual({ javascript: true, python: true, typescript: false });
    expect(availablePlaygroundLanguages(await getSandboxRuntimeStatus()).map((l) => l.id)).toEqual(['javascript', 'python', 'r', 'ruby', 'lua', 'sql']);
    await markSandboxRuntimeReady('typescript');
    expect(availablePlaygroundLanguages(await getSandboxRuntimeStatus()).map((l) => l.id)).toEqual(['javascript', 'python', 'typescript', 'r', 'ruby', 'lua', 'sql']);
    await resetSandboxRuntimeStatus();
    expect((await getSandboxRuntimeStatus()).python).toBe(false);
  });

  it('does not claim an engine is installed when storage cannot be read', async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error('storage unavailable'));
    expect(await getSandboxRuntimeStatus()).toEqual({ javascript: true, python: false, typescript: false });
  });

  it('marks Python ready only after a successful run from its page', async () => {
    const requests: Array<{ id: string } | null> = [];
    const unsubscribe = pythonSandbox.subscribe((request) => requests.push(request));
    const pending = pythonSandbox.run('print(1)');
    let request = requests.find((item) => item !== null);
    for (let i = 0; i < 10 && !request; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      request = requests.find((item) => item !== null);
    }
    expect(request).toBeTruthy();
    pythonSandbox.receive(JSON.stringify({ atlas: 'python', kind: 'done', requestId: request!.id, ok: true }));
    await pending;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((await getSandboxRuntimeStatus()).python).toBe(true);
    unsubscribe();
  });

  it('marks TypeScript ready only after a successful compile, not after a failed one', async () => {
    const requests: Array<{ id: string } | null> = [];
    const unsubscribe = typescriptCompiler.subscribe((request) => requests.push(request));
    const failed = typescriptCompiler.compile('const n: number = "x";');
    const first = await nextRequest(requests);
    typescriptCompiler.receive(JSON.stringify({ atlas: 'typescript', kind: 'done', requestId: first.id, ok: false, problems: [{ line: 1, message: 'bad type' }] }));
    expect(await failed).toMatchObject({ ok: false });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((await getSandboxRuntimeStatus()).typescript).toBe(false);
    const compiled = typescriptCompiler.compile('const n: number = 1;');
    const second = await nextRequest(requests, [first.id]);
    typescriptCompiler.receive(JSON.stringify({ atlas: 'typescript', kind: 'done', requestId: second.id, ok: true, js: 'const n = 1;' }));
    expect(await compiled).toEqual({ ok: true, js: 'const n = 1;' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((await getSandboxRuntimeStatus()).typescript).toBe(true);
    unsubscribe();
  });
});

describe('saved snippets', () => {
  it('saves, lists newest first, loads fields and deletes a snippet', async () => {
    const first = await saveSnippet({ name: ' Hello ', language: 'javascript', code: "console.log('hi');", input: 'in', now: 1000 });
    expect(first.ok).toBe(true);
    const second = await saveSnippet({ name: 'Second', language: 'python', code: 'print(2)', now: 2000 });
    expect(second.ok).toBe(true);
    const listed = await listSnippets();
    expect(listed.map((snippet) => snippet.name)).toEqual(['Second', 'Hello']);
    expect(listed[1]).toMatchObject({ language: 'javascript', code: "console.log('hi');", input: 'in', savedAt: 1000 });
    expect(await deleteSnippet(listed[0].id)).toBe(true);
    expect((await listSnippets()).map((snippet) => snippet.name)).toEqual(['Hello']);
    expect(await deleteSnippet('missing')).toBe(false);
  });

  it('refuses blank names, blank code, long code and the 31st snippet', async () => {
    expect(await saveSnippet({ name: '  ', language: 'javascript', code: 'x', now: 1 })).toEqual({ ok: false, error: 'Give the snippet a name.' });
    expect(await saveSnippet({ name: 'Empty', language: 'javascript', code: '   ', now: 1 })).toMatchObject({ ok: false });
    expect(await saveSnippet({ name: 'Long', language: 'javascript', code: 'x'.repeat(20_001), now: 1 })).toMatchObject({ ok: false });
    for (let i = 0; i < MAX_SNIPPETS; i += 1) {
      expect((await saveSnippet({ name: `S${i}`, language: 'javascript', code: 'x', now: 100 + i })).ok).toBe(true);
    }
    expect(await saveSnippet({ name: 'Too many', language: 'javascript', code: 'x', now: 500 })).toEqual({
      ok: false, error: `There are already ${MAX_SNIPPETS} saved snippets. Delete one first.`,
    });
  });

  it('drops damaged snippets from storage and survives broken JSON', async () => {
    await AsyncStorage.setItem('atlas-sandbox-snippets-v1', JSON.stringify([
      { id: 'ok', name: 'Ok', language: 'javascript', code: '1', input: '', savedAt: 10 },
      { id: 'bad', name: 'Bad', language: 'cobol', code: '1', input: '', savedAt: 20 },
      { id: 'bad2', name: '', language: 'javascript', code: '1', input: '', savedAt: 30 },
      null,
    ]));
    expect((await listSnippets()).map((snippet) => snippet.id)).toEqual(['ok']);
    await AsyncStorage.setItem('atlas-sandbox-snippets-v1', 'broken json');
    expect(await listSnippets()).toEqual([]);
  });

  it('uses distinct ids when two snippets are saved in the same millisecond', async () => {
    const a = await saveSnippet({ name: 'A', language: 'javascript', code: '1', now: 5000 });
    const b = await saveSnippet({ name: 'B', language: 'javascript', code: '2', now: 5000 });
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.snippet.id).not.toBe(b.snippet.id);
  });
});

describe('playground Stop', () => {
  it('stops the JavaScript, Python and TypeScript engines from the screen button', () => {
    const sandboxStop = jest.spyOn(codeSandbox, 'stop').mockImplementation(() => undefined);
    const pythonStop = jest.spyOn(pythonSandbox, 'stop').mockImplementation(() => undefined);
    const tsStop = jest.spyOn(typescriptCompiler, 'stop').mockImplementation(() => undefined);
    stopPlayground();
    expect(sandboxStop).toHaveBeenCalledTimes(1);
    expect(pythonStop).toHaveBeenCalledTimes(1);
    expect(tsStop).toHaveBeenCalledTimes(1);
  });
});
