import { useWorkFolder, workRootForProject } from '../../../src/coding/workFolder';

it('opens the saved work folder for a team project that reads code', async () => {
  (globalThis as { atlasHost?: unknown }).atlasHost = {
    pickFolder: async () => null,
    grantFolder: async () => ({ ok: true }),
  };
  try {
    useWorkFolder.setState({ folder: 'C:\\code\\shop' });
    await expect(workRootForProject('p1')).resolves.toBe('/C:/code/shop');
    await expect(workRootForProject(undefined)).resolves.toBeNull();
  } finally {
    useWorkFolder.setState({ folder: '' });
    delete (globalThis as { atlasHost?: unknown }).atlasHost;
  }
});
