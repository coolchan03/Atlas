import { linkDocName, linkDocText, saveLinkToProject } from '../../../src/knowledge/saveLink';

const save = jest.fn(async () => 1);
beforeEach(() => save.mockClear());

it('names a page by its first heading, else by its address', () => {
  expect(linkDocName('https://a.test/x', 'intro\n# Rust ownership\nmore')).toBe('Rust ownership');
  expect(linkDocName('https://a.test/guides/setup/?ref=1', 'no heading')).toBe('a.test guides setup');
  expect(linkDocText('https://a.test', ' body ', new Date('2026-12-14T10:00:00Z'))).toBe('Source: https://a.test\nRead on: 2026-12-14\n\nbody');
});

it('reads the page and saves it into the project', async () => {
  const read = jest.fn(async () => '# Notes\nhello');
  const said = await saveLinkToProject('p1', ' https://a.test/n ', { read, save });
  expect(said).toBe('Saved "Notes" to the project\'s knowledge base. Its chats can search it now.');
  expect(read).toHaveBeenCalledWith('https://a.test/n', 120000);
  expect(save).toHaveBeenCalledWith({ projectId: 'p1', name: 'Notes', text: expect.stringContaining('Source: https://a.test/n') });
});

it('saves nothing outside a project, for a bad address, a failed read or an empty page', async () => {
  const read = jest.fn(async () => 'The page at x returned no readable content.');
  expect(await saveLinkToProject(undefined, 'https://a.test', { read, save })).toMatch(/Open a project/);
  expect(await saveLinkToProject('p', 'a.test', { read, save })).toMatch(/full address/);
  expect(await saveLinkToProject('p', 'https://a.test', { read, save })).toMatch(/no text/);
  expect(await saveLinkToProject('p', 'https://a.test', { read: async () => { throw new Error('HTTP 404: Not Found'); }, save })).toBe('The page could not be read: HTTP 404: Not Found');
  expect(save).not.toHaveBeenCalled();
});

it('does not go online in off-grid mode', async () => {
  const read = jest.fn(async () => 'x');
  expect(await saveLinkToProject('p', 'https://a.test', { offGrid: () => true, read, save })).toMatch(/Off-grid/);
  expect(read).not.toHaveBeenCalled();
});
