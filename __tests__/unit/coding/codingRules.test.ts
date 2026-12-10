import { loadCodingRules, CODING_RULES_FILE } from '../../../src/coding/codingRules';
import { runCodingRole } from '../../../src/coding/codingRole';

describe('coding role loads the project rules file', () => {
  it('puts the rules text into the prompt the coding role sends', async () => {
    const rulesText = '# Rules\n- Max 500 lines per file.\n- Commit style: imperative mood.';
    const readText = jest.fn(async (path: string) => (path === CODING_RULES_FILE ? rulesText : null));
    const rules = await loadCodingRules(readText);

    let sentPrompt = '';
    await runCodingRole({
      task: 'Add a totals helper',
      rules,
      generate: async prompt => {
        sentPrompt = prompt;
        return { files: [] };
      },
      writeFile: async () => undefined,
    });

    expect(readText).toHaveBeenCalledWith(CODING_RULES_FILE);
    expect(sentPrompt).toContain('- Max 500 lines per file.');
    expect(sentPrompt).toContain('Add a totals helper');
  });
});
