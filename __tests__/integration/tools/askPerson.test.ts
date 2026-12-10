import { runPersonTool, usePersonQuestions, answerPersonQuestion } from '../../../src/services/tools/personTools';

describe('ask the person', () => {
  it('shows the question, pauses the task, and returns the answer to the model', async () => {
    usePersonQuestions.setState({ questions: [] });
    const pending = runPersonTool({ name: 'ask_person', arguments: { question: 'Which invoice?', options: 'March, April' } });

    const [shown] = usePersonQuestions.getState().questions;
    expect(shown.question).toBe('Which invoice?');
    expect(shown.options).toEqual(['March', 'April']);

    expect(answerPersonQuestion(shown.id, 'April')).toBe(true);
    await expect(pending).resolves.toBe('The person answered: April');
    expect(usePersonQuestions.getState().questions).toHaveLength(0);
  });
});
