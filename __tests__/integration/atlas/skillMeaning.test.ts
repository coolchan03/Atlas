/**
 * A skill that matches the message by meaning (no shared word) is used automatically with no question. A keyword match is also
 * used without a question. Only the embedding model and the system Alert are faked.
 */
import { Alert } from 'react-native';
import { installNativeBoundary } from '../../harness/nativeBoundary';
import { embeddingService } from '../../../src/services/rag/embedding';
import { approvedSkillFor } from '../../../src/skills/skillMeaning';
import { skillsNote } from '../../../src/skills/selectSkills';

beforeEach(() => { installNativeBoundary({ fs: true }); jest.restoreAllMocks(); });

const skill = (name: string, description: string) => ({ name, description, body: `Do ${name} steps.`, userInvocable: true, enabled: true, addedAt: 0, files: [] } as any);
const vectors: Record<string, number[]> = {
  'trip planner: Plan a trip to see family in Spain': [1, 0, 0],
  'book somewhere to stay abroad with my relatives': [0.9, 0.2, 0],
  'what is the weather like': [0, 0, 1],
};

function fakeEmbedding() {
  jest.spyOn(embeddingService, 'isLoaded').mockReturnValue(true);
  jest.spyOn(embeddingService, 'embed').mockImplementation(async (text: string) => vectors[text] ?? [0, 1, 0]);
}

it('uses a skill matched by meaning automatically, with no question', async () => {
  fakeEmbedding();
  const alert = jest.spyOn(Alert, 'alert');
  const skills = [skill('trip-planner', 'Plan a trip to see family in Spain')];
  const message = 'book somewhere to stay abroad with my relatives';

  const approved = await approvedSkillFor(message, skills);
  expect(alert).not.toHaveBeenCalled();
  expect(approved?.name).toBe('trip-planner');
  expect(skillsNote(message, skills, { contextTokens: 4096, approved })).toContain('SKILL "trip-planner"');
});

it('shows the skill catalog with no tool enabled, so skills work without a tool switch', async () => {
  fakeEmbedding();
  const skills = [skill('trip-planner', 'Plan a trip to see family in Spain')];
  const note = skillsNote('hello', skills, { contextTokens: 4096 });
  expect(note).toContain('/trip-planner:');
  expect(note).toMatch(/skills are not tools/);
});

it('adds no skill when nothing is close enough, and never asks', async () => {
  fakeEmbedding();
  const alert = jest.spyOn(Alert, 'alert');
  expect(await approvedSkillFor('what is the weather like', [skill('trip-planner', 'Plan a trip to see family in Spain')])).toBeUndefined();
  expect(alert).not.toHaveBeenCalled();
});
