import * as DT from '../src/atlasTools/deviceTools';
import { completeSmallTask } from '../src/services/engines';
import { runCodingTask } from '../src/coding/codingTool';

jest.mock('../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../src/atlasTools/deviceTools', () => ({
  readFile: jest.fn(),
  readWholeText: jest.fn(),
  writeFile: jest.fn(),
  readBudget: () => 6000,
}));

const model = completeSmallTask as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (DT.readFile as jest.Mock).mockResolvedValue('File not found: CODING_RULES.md');
  (DT.readWholeText as jest.Mock).mockResolvedValue(null);
  model.mockResolvedValue(JSON.stringify({ files: [{ path: 'src/a.ts', content: 'export const a = 1;', summary: 'Adds a.' }] }));
});

describe('bug hunt: coding task when the file layer does not save', () => {
  it('stops and reports the refusal when the preview could not be prepared, instead of claiming the file was written', async () => {
    (DT.writeFile as jest.Mock).mockResolvedValue('Nothing was written because Atlantis could not prepare a safe preview: The proposed file is too large to preview safely.');
    const reply = await runCodingTask('Write src/a.ts');
    expect(reply).toContain('Stopped: Nothing was written because Atlantis could not prepare a safe preview');
    expect(reply).not.toContain('Lines changed');
  });

  it('stops and reports when the file changed after the preview', async () => {
    (DT.writeFile as jest.Mock).mockResolvedValue('The file changed after the preview. Nothing was written; ask again to review the current file.');
    const reply = await runCodingTask('Write src/a.ts');
    expect(reply).toContain('Stopped: The file changed after the preview.');
    expect(reply).not.toContain('Lines changed');
  });
});
