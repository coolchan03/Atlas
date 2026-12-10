import { runCodingRole } from '../../../src/coding/codingRole';

describe('coding output stays on disk', () => {
  it('writes a 2000-line file and adds only its path and summary to the chat', async () => {
    const bigBody = Array.from({ length: 2000 }, (_, i) => `export const line${i} = ${i};`).join('\n');
    const written: Array<{ path: string; content: string }> = [];

    const result = await runCodingRole({
      task: 'Generate the constants module',
      rules: '',
      generate: async () => ({
        files: [{ path: 'src/generated/constants.ts', content: bigBody, summary: 'Generated constants for all 2000 lines.' }],
      }),
      writeFile: async (path, content) => {
        written.push({ path, content });
      },
    });

    expect(written).toEqual([{ path: 'src/generated/constants.ts', content: bigBody }]);
    expect(result.paths).toEqual(['src/generated/constants.ts']);
    expect(result.chatMessage).toBe('src/generated/constants.ts: Generated constants for all 2000 lines.');
    expect(result.chatMessage).not.toContain('line1999');
  });
});
