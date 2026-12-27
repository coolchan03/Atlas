/** read_url refuses hostile HTML before the parser runs and returns a clear error. */
import { HTML_LIMIT_MESSAGE } from '../../../../src/utils/boundedHtml';

jest.mock('../../../../src/atlasTools/deviceTools', () => ({ lastFileRead: 0, confirm: jest.fn(async () => true) }));
jest.mock('../../../../src/atlasTools/offGridState', () => ({ NETWORK_TOOLS: ['read_url'], offGridOn: () => false }));
jest.mock('../../../../src/services/tools/webSearchProviders', () => ({ searchWeb: jest.fn() }));
jest.mock('../../../../src/services/rag', () => ({ ragService: { searchProject: jest.fn(), saveProjectNote: jest.fn() } }));
jest.mock('../../../../src/study/studyTools', () => ({ runStudyTool: jest.fn() }));
jest.mock('../../../../src/atlasTools/offlineLibrary', () => ({ libraryToolAnswer: jest.fn() }));
jest.mock('../../../../src/schedule/createFromTool', () => ({ createScheduledTask: jest.fn() }));

const { readPage } = require('../../../../src/services/tools/handlers') as typeof import('../../../../src/services/tools/handlers');

describe('read_url bounded HTML', () => {
  it('rejects deeply nested hostile HTML with the bounded error', async () => {
    const hostile = `${'<div>'.repeat(80)}deep${'</div>'.repeat(80)}`;
    (global as unknown as { fetch: jest.Mock }).fetch = jest.fn(async () => ({ ok: true, url: 'https://a.org/deep', text: async () => hostile }));
    await expect(readPage('https://a.org/deep')).rejects.toThrow(HTML_LIMIT_MESSAGE);
  });

  it('rejects an oversized page body before parsing', async () => {
    const huge = `<html><body><p>${'x'.repeat(2_000_100)}</p></body></html>`;
    (global as unknown as { fetch: jest.Mock }).fetch = jest.fn(async () => ({ ok: true, url: 'https://a.org/huge', text: async () => huge }));
    await expect(readPage('https://a.org/huge')).rejects.toThrow(HTML_LIMIT_MESSAGE);
  });
});
