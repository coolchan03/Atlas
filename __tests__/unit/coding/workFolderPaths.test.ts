import { inWorkFolder, isInside, pathForChat, useWorkFolder, virtualFolder } from '../../../src/coding/workFolder';
import { useChatStore } from '../../../src/stores/chatStore';

const g = globalThis as { atlasHost?: unknown };
const FOLDER = 'C:\\code\\shop';

describe('work folder paths', () => {
  it('turns a Windows folder into a virtual path and places relative paths under it', () => {
    expect(virtualFolder('C:\\code\\shop\\')).toBe('/C:/code/shop');
    expect(inWorkFolder('src/app.js', FOLDER)).toBe('/C:/code/shop/src/app.js');
    expect(inWorkFolder('.\\src\\app.js', FOLDER)).toBe('/C:/code/shop/src/app.js');
  });

  it('leaves absolute paths, drive paths and paths that climb out alone', () => {
    for (const p of ['/atlas/files/a.md', 'D:\\other\\a.js', '\\\\server\\share\\a.js', '../secret.txt', 'src/../../secret.txt']) {
      expect(inWorkFolder(p, FOLDER)).toBe(p);
    }
    expect(inWorkFolder('src/app.js', '')).toBe('src/app.js');
  });

  describe('per chat', () => {
    const grant = jest.fn().mockResolvedValue({ ok: true });
    beforeEach(() => {
      useWorkFolder.setState({ folder: FOLDER });
      g.atlasHost = { pickFolder: async () => FOLDER, grantFolder: grant };
      useChatStore.setState({ conversations: [
        { id: 'code', kind: 'coding', messages: [] } as never,
        { id: 'talk', messages: [] } as never,
      ] });
    });
    afterEach(() => { delete g.atlasHost; useWorkFolder.setState({ folder: '' }); });

    it('uses the work folder in a coding chat only', async () => {
      expect(await pathForChat('src/app.js', 'code')).toBe('/C:/code/shop/src/app.js');
      expect(await pathForChat('notes/plan.md', 'talk')).toBe('notes/plan.md');
      expect(await pathForChat('src/app.js', undefined)).toBe('src/app.js');
      expect(grant).toHaveBeenCalledWith(FOLDER);
    });

    it('refuses a path outside the work folder in a coding chat and allows one inside it', async () => {
      expect(await pathForChat('C:\\code\\shop\\src\\a.js', 'code')).toBe('C:\\code\\shop\\src\\a.js');
      await expect(pathForChat('C:\\Users\\me\\.ssh\\id_rsa', 'code')).rejects.toThrow('outside it');
      await expect(pathForChat('/atlas/files/x.md', 'code')).rejects.toThrow('outside it');
      expect(await pathForChat('D:\\other\\a.js', 'talk')).toBe('D:\\other\\a.js');
      expect(isInside('/C:/code/shop/src/a.js', FOLDER)).toBe(true);
      expect(isInside('C:\\code\\shopping\\a.js', FOLDER)).toBe(false);
      expect(isInside('C:\\code\\shop\\..\\..\\Windows\\a.dll', FOLDER)).toBe(false);
      await expect(pathForChat('C:\\code\\shop\\..\\..\\Users\\me\\.ssh\\id_rsa', 'code')).rejects.toThrow('without ..');
      await expect(pathForChat('src/../../secret.txt', 'code')).rejects.toThrow('without ..');
    });

    it('leaves the path alone when the folder cannot be opened', async () => {
      grant.mockResolvedValueOnce({ ok: false });
      useWorkFolder.setState({ folder: 'C:\\gone' });
      expect(await pathForChat('src/app.js', 'code')).toBe('src/app.js');
    });
  });
});
