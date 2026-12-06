import { insertSavedPrompt, normalizePrompts, validatedPrompt } from '../../src/prompts/policy';
import { usePromptLibrary } from '../../src/prompts/store';
beforeEach(() => usePromptLibrary.setState({ prompts: [] }));
it('creates, edits and deletes an explicitly saved prompt without duplicating it', () => {
  const store = usePromptLibrary.getState();
  const id = store.save({ title: '  Review  ', text: 'Check figures.' });
  store.save({ id, title: 'Review again', text: 'Check calculations.' });
  expect(usePromptLibrary.getState().prompts).toMatchObject([{ id, title: 'Review again', text: 'Check calculations.' }]);
  expect(() => store.save({ id: 'missing', title: 'x', text: 'y' })).toThrow();
  store.remove(id);
  expect(usePromptLibrary.getState().prompts).toEqual([]);
});
it('validates inputs, normalizes duplicate imports, and appends without sending', () => {
  expect(() => validatedPrompt({ title: '', text: 'x' })).toThrow();
  expect(() => validatedPrompt({ title: 'x', text: 'x'.repeat(8001) })).toThrow();
  const one = { id: 'one', title: 'One', text: 'Old', updatedAt: 1 };
  expect(normalizePrompts([one, null, { ...one, text: 'New', updatedAt: 2 }])).toEqual([{ ...one, text: 'New', updatedAt: 2 }]);
  expect(insertSavedPrompt('Draft ', 'Prompt')).toBe('Draft\n\nPrompt');
});
