import { gradeLabAnswer, validateLabCase } from '../src/learning/agentLab';
import { agentSettings, projectSettings, keepCheckpoint, uniqueMemories } from '../src/configuration/checkpoints';

test('agent baseline checks each required fact, not a model self-grade', () => {
  const test = { question: 'List two colors', expected: 'red\nblue' };
  expect(gradeLabAnswer('red', test).score).toBe(0.5);
  expect(gradeLabAnswer('red and blue', test).score).toBe(1);
  expect(() => validateLabCase({ question: 'Question', expected: '' })).toThrow();
});
test('checkpoints are allowlisted and capacity does not silently delete old ones', () => {
  const a = { id: 'x', name: 'x', description: '', systemPrompt: 'prompt', memories: ['private'], createdAt: '', updatedAt: '' };
  expect(agentSettings(a)).not.toHaveProperty('memories');
  expect(agentSettings(a)).not.toHaveProperty('id');
  const p = { id: 'p', name: 'p', description: '', systemPrompt: '', createdAt: '', updatedAt: '', pinVerifier: 'secret', protectedBlob: 'blob' };
  expect(projectSettings(p)).not.toHaveProperty('pinVerifier');
  expect(projectSettings(p)).not.toHaveProperty('protectedBlob');
  const c = { id: '1', at: 0, settings: agentSettings(a) };
  expect(() => keepCheckpoint(Array(10).fill(c), c)).toThrow('full');
  expect(uniqueMemories(['A fact', 'a  fact', '', 'another'])).toEqual(['A fact', 'another']);
});
