/** Web and Windows save paths behind the shared picker shim: save, cancel, and reopen after a cancel. */
const mockBackend: any = {};
jest.mock('../../../web/src/host/fs', () => ({
  fs: () => mockBackend,
  norm: (p: string) => p.replace(/^file:\/\//, ''),
  baseName: (p: string) => p.split('/').pop() || '',
  dirName: (p: string) => p.slice(0, p.lastIndexOf('/')) || '/',
}));

const { saveToUser } = require('../../../web/src/host/files');
const { saveDocuments } = require('../../../web/src/shims/documents-picker');

const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;

afterEach(() => {
  delete (globalThis as any).atlasHost;
  delete (globalThis as any).document;
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
});

describe('Windows native save dialog path (F08)', () => {
  it('reports the chosen destination, turns Cancel into OPERATION_CANCELED, and allows a new save after Cancel', async () => {
    const saveFile = jest.fn()
      .mockResolvedValueOnce('C:/Docs/report.csv')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('C:/Docs/report-final.csv');
    (globalThis as any).atlasHost = { saveFile };

    await expect(saveDocuments({ sourceUris: ['file:///atlas/x.csv'], fileName: 'report.csv', mimeType: 'text/csv' }))
      .resolves.toEqual([{ uri: 'file://C:/Docs/report.csv', name: 'report.csv' }]);
    await expect(saveDocuments({ sourceUris: ['file:///atlas/x.csv'], fileName: 'report.csv', mimeType: 'text/csv' }))
      .rejects.toMatchObject({ code: 'OPERATION_CANCELED' });
    await expect(saveDocuments({ sourceUris: ['file:///atlas/x.csv'], fileName: 'report.csv', mimeType: 'text/csv' }))
      .resolves.toEqual([{ uri: 'file://C:/Docs/report-final.csv', name: 'report.csv' }]);
    expect(saveFile).toHaveBeenCalledTimes(3);
    expect(saveFile).toHaveBeenLastCalledWith({ path: '/atlas/x.csv', fileName: 'report.csv' });
  });
});

describe('browser download save path (F08)', () => {
  it('downloads the file with the requested name through a temporary link', async () => {
    mockBackend.getFile = jest.fn(async () => new Blob(['title,value\nA,1\n'], { type: 'text/csv' }));
    const anchor = { href: '', download: '', click: jest.fn(), remove: jest.fn() };
    const appendChild = jest.fn();
    (globalThis as any).document = { createElement: jest.fn(() => anchor), body: { appendChild } };
    URL.createObjectURL = jest.fn(() => 'blob:mock-report');
    URL.revokeObjectURL = jest.fn();

    await expect(saveToUser('/atlas/report.csv', 'report.csv', 'text/csv')).resolves.toBe('file:///atlas/report.csv');
    expect(anchor.download).toBe('report.csv');
    expect(anchor.href).toBe('blob:mock-report');
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(anchor.remove).toHaveBeenCalledTimes(1);
    expect(appendChild).toHaveBeenCalledWith(anchor);
  });
});
