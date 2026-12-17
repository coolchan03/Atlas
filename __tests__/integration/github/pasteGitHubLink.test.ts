/**
 * A GitHub link in a message: the code is read with the saved token, given to the model, and the scratch copy is deleted with the
 * chat. Only the Keychain (token), the network (GitHub) and the file system are replaced; the rest is the real code.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

// The file system fake must be in place before the app modules load (they read the file system module at import).
installNativeBoundary({ fs: true });
const RNFS = require('react-native-fs');
const Keychain = require('react-native-keychain');
const { useGitHubRepos } = require('../../../src/services/github/githubRepos');
const { pastedGitHubCode, forgetPastedCode } = require('../../../src/screens/ChatScreen/pasteCodeTurn');

const reply = (body: unknown) => ({ status: 200, ok: true, text: async () => JSON.stringify(body) });
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const scratch = async () => (await RNFS.readDir(RNFS.CachesDirectoryPath)).filter((f: { name: string }) => f.name.startsWith('gh-paste-'));

describe('pasted GitHub links', () => {
  beforeEach(() => {
    jest.spyOn(Keychain, 'getGenericPassword').mockResolvedValue({ username: 'github', password: 'tok', service: 'x' });
    useGitHubRepos.setState({ repos: ['octo/cat'] });
  });
  afterEach(() => { jest.restoreAllMocks(); });

  it('gives the model the files in a folder, and deletes the scratch copy with the chat', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.endsWith('/repos/octo/cat/contents/src?ref=main')) return reply([
        { name: 'a.ts', path: 'src/a.ts', type: 'file', size: 20 },
        { name: 'logo.png', path: 'src/logo.png', type: 'file', size: 5 },
      ]) as never;
      if (u.endsWith('/repos/octo/cat/contents/src/a.ts?ref=main')) return reply({ type: 'file', content: b64('export const a = 1;'), sha: 's', size: 20 }) as never;
      return { status: 404, ok: false, text: async () => JSON.stringify({ message: 'Not Found' }) } as never;
    });

    const prompt = await pastedGitHubCode('check https://github.com/octo/cat/tree/main/src please', 'chat-1');

    expect(prompt).toContain('[Code from GitHub, octo/cat/src');
    expect(prompt).toContain('--- src/a.ts ---\nexport const a = 1;');
    expect(await scratch()).toHaveLength(1);

    await forgetPastedCode('chat-1');

    expect(await scratch()).toHaveLength(0);
  });

  it('tells the model when the repo is not on the allowed list, and reads nothing', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    const prompt = await pastedGitHubCode('see https://github.com/other/secret', 'chat-2');
    expect(prompt).toContain('other/secret is not on your allowed repo list');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps a session-only chat GitHub copy in memory without writing a scratch folder', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.endsWith('/repos/octo/cat/contents/src/private.ts?ref=main')) {
        return reply({ type: 'file', content: b64('export const sessionOnly = true;'), sha: 's', size: 31 }) as never;
      }
      return { status: 404, ok: false, text: async () => JSON.stringify({ message: 'Not Found' }) } as never;
    });

    const prompt = await pastedGitHubCode('review https://github.com/octo/cat/blob/main/src/private.ts', 'private-chat', { persist: false });

    expect(prompt).toContain('export const sessionOnly = true;');
    expect(await scratch()).toHaveLength(0);
  });
});
