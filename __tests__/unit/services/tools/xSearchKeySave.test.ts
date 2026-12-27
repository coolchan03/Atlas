import * as Keychain from 'react-native-keychain';
import { useXSearchSettings } from '../../../../src/services/tools/xSearch';

const setGenericPassword = Keychain.setGenericPassword as jest.Mock;
const getGenericPassword = Keychain.getGenericPassword as jest.Mock;
const resetGenericPassword = Keychain.resetGenericPassword as jest.Mock;

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('X search key saves are serialized and report failures', () => {
  beforeEach(async () => {
    setGenericPassword.mockReset().mockResolvedValue(true);
    getGenericPassword.mockReset().mockResolvedValue(false);
    resetGenericPassword.mockReset().mockResolvedValue(true);
    useXSearchSettings.setState({ apiKey: '', model: 'grok-4.5', keyStatus: 'idle', keyError: null });
    // Let any write queued by an earlier test finish before this one starts.
    useXSearchSettings.getState().setKey('');
    await useXSearchSettings.getState().saveKey();
    setGenericPassword.mockClear();
    resetGenericPassword.mockClear();
  });

  it('writes one value at a time and keeps only the latest pending value', async () => {
    const first = deferred<boolean>();
    setGenericPassword.mockImplementationOnce(() => first.promise).mockResolvedValueOnce(true);
    useXSearchSettings.getState().setKey('a');
    expect(setGenericPassword).toHaveBeenCalledTimes(1);
    expect(setGenericPassword).toHaveBeenLastCalledWith('xai', 'a', expect.objectContaining({ service: 'ai.offgridmobile.xai' }));
    useXSearchSettings.getState().setKey('ab');
    useXSearchSettings.getState().setKey('abc');
    expect(setGenericPassword).toHaveBeenCalledTimes(1);
    expect(useXSearchSettings.getState().apiKey).toBe('abc');
    expect(useXSearchSettings.getState().keyStatus).toBe('saving');

    first.resolve(true);
    await tick();
    expect(setGenericPassword).toHaveBeenCalledTimes(2);
    expect(setGenericPassword).toHaveBeenLastCalledWith('xai', 'abc', expect.objectContaining({ service: 'ai.offgridmobile.xai' }));
    await tick();
    expect(useXSearchSettings.getState().keyStatus).toBe('saved');
    expect(useXSearchSettings.getState().keyError).toBeNull();
  });

  it('shows a keychain failure and lets the person save again', async () => {
    setGenericPassword.mockRejectedValueOnce(new Error('keychain locked'));
    useXSearchSettings.getState().setKey(' secret ');
    await tick();
    expect(useXSearchSettings.getState().keyStatus).toBe('error');
    expect(useXSearchSettings.getState().keyError).toContain('keychain locked');
    expect(useXSearchSettings.getState().apiKey).toBe('secret');

    setGenericPassword.mockResolvedValueOnce(true);
    await expect(useXSearchSettings.getState().saveKey()).resolves.toBe(true);
    expect(setGenericPassword).toHaveBeenLastCalledWith('xai', 'secret', expect.objectContaining({ service: 'ai.offgridmobile.xai' }));
    expect(useXSearchSettings.getState().keyStatus).toBe('saved');
    expect(useXSearchSettings.getState().keyError).toBeNull();
  });

  it('resolves false from saveKey when the secure store refuses the key', async () => {
    setGenericPassword.mockRejectedValueOnce(new Error('denied'));
    useXSearchSettings.setState({ apiKey: 'secret' });
    await expect(useXSearchSettings.getState().saveKey()).resolves.toBe(false);
    expect(useXSearchSettings.getState().keyStatus).toBe('error');
    expect(useXSearchSettings.getState().keyError).toContain('denied');
  });

  it('does not let an older keychain read overwrite a key typed meanwhile', async () => {
    const reading = deferred<{ password: string }>();
    getGenericPassword.mockImplementationOnce(() => reading.promise);
    setGenericPassword.mockResolvedValue(true);
    const loading = useXSearchSettings.getState().loadSecureKey();
    useXSearchSettings.getState().setKey('new-key');
    reading.resolve({ password: 'old-key' });
    await loading;
    expect(useXSearchSettings.getState().apiKey).toBe('new-key');
    await useXSearchSettings.getState().saveKey();
    expect(useXSearchSettings.getState().apiKey).toBe('new-key');
  });
});
