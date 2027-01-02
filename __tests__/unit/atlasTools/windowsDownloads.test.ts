/** Windows agent mode can save files in the person's Downloads folder; every other drive folder stays closed. */
import * as DT from '../../../src/atlasTools/deviceTools';

const g = globalThis as { atlasHost?: unknown };

afterEach(() => { delete g.atlasHost; });

describe('Windows Downloads folder through resolvePath', () => {
  it('accepts a plain drive path in Downloads and returns the virtual path the file layer uses', async () => {
    const grantFolder = jest.fn(async (dir: string) => ({ ok: dir === '/C:/Users/Me/Downloads' }));
    g.atlasHost = { platform: 'win32', pickFolder: jest.fn(), grantFolder };
    await expect(DT.resolvePath('C:\\Users\\Me\\Downloads\\note.txt')).resolves.toBe('/C:/Users/Me/Downloads/note.txt');
    expect(grantFolder).toHaveBeenCalledWith('/C:/Users/Me/Downloads');
  });

  it('accepts a virtual drive path in Downloads, lower-case drive letters and subfolders', async () => {
    const grantFolder = jest.fn(async (dir: string) => ({ ok: dir === '/C:/Users/Me/Downloads' }));
    g.atlasHost = { platform: 'win32', pickFolder: jest.fn(), grantFolder };
    await expect(DT.resolvePath('/c:/Users/Me/Downloads/note.txt')).resolves.toBe('/C:/Users/Me/Downloads/note.txt');
    await expect(DT.resolvePath('file:///C:/Users/Me/Downloads/Plans/new%20notes.txt')).resolves.toBe('/C:/Users/Me/Downloads/Plans/new notes.txt');
    await expect(DT.resolvePath('C:\\Users\\Me\\Downloads\\Sub\\list.txt')).resolves.toBe('/C:/Users/Me/Downloads/Sub/list.txt');
  });

  it('still refuses paths outside Downloads that the person did not pick', async () => {
    const grantFolder = jest.fn(async () => ({ ok: false }));
    g.atlasHost = { platform: 'win32', pickFolder: jest.fn(), grantFolder };
    await expect(DT.resolvePath('C:\\Windows\\System32\\x.dll')).rejects.toThrow(/Outside allowed storage/);
    expect(grantFolder).toHaveBeenCalled();
    expect((grantFolder.mock.calls as unknown[][]).every((call) => call[0] !== '/C:')).toBe(true);
  });

  it('refuses .. before asking the host, drive-relative paths, and drive paths off Windows', async () => {
    const grantFolder = jest.fn(async () => ({ ok: true }));
    g.atlasHost = { platform: 'win32', pickFolder: jest.fn(), grantFolder };
    await expect(DT.resolvePath('C:\\Users\\Me\\Downloads\\..\\Secret\\x.txt')).rejects.toThrow('..');
    await expect(DT.resolvePath('C:note.txt')).rejects.toThrow(/Give a full path/);
    expect(grantFolder).not.toHaveBeenCalled();
    delete g.atlasHost;
    await expect(DT.resolvePath('C:\\Users\\Me\\Downloads\\note.txt')).rejects.toThrow(/Invalid characters/);
  });
});
