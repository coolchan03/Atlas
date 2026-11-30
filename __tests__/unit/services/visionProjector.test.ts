import { hasArchivedVision } from '../../../src/services/visionProjector';

const model = (extra: object) => ({ id: 'm', engine: 'llama', filePath: '/m.gguf', ...extra }) as any;
const archived = { vision: { path: '/mm.gguf', fileName: 'mm.gguf', archivedAt: 't' } };

describe('hasArchivedVision', () => {
  it('is true only for a local llama model whose vision file is archived and not attached', () => {
    expect(hasArchivedVision(model({ archivedAttachments: archived }))).toBe(true);
    expect(hasArchivedVision(model({ archivedAttachments: archived, mmProjPath: '/mm.gguf' }))).toBe(false); // already back
    expect(hasArchivedVision(model({}))).toBe(false);
    expect(hasArchivedVision(model({ engine: 'litert', archivedAttachments: archived }))).toBe(false);
    expect(hasArchivedVision(undefined)).toBe(false);
  });
});
