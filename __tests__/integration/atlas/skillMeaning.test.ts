/**
 * A skill that matches the message by meaning (no shared word) is offered with a question: a yes adds its instructions, a no adds
 * nothing. A keyword match is used without asking. Only the embedding model and the system Alert are faked.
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

it('asks before using a skill matched by meaning, and uses it only on yes', async () => {
  fakeEmbedding();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { (buttons as any[])[1].onPress(); });
  const skills = [skill('trip-planner', 'Plan a trip to see family in Spain')];
  const message = 'book somewhere to stay abroad with my relatives';

  const approved = await approvedSkillFor(message, skills);
  expect(alert).toHaveBeenCalledWith('Use the skill "trip-planner" for this?', expect.any(String), expect.any(Array), expect.anything());
  expect(approved?.name).toBe('trip-planner');
  expect(skillsNote(message, skills, { contextTokens: 4096, approved })).toContain('SKILL "trip-planner"');
});

it('adds nothing when the person says not this time', async () => {
  fakeEmbedding();
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { (buttons as any[])[0].onPress(); });
  const skills = [skill('trip-planner', 'Plan a trip to see family in Spain')];
  expect(await approvedSkillFor('book somewhere to stay abroad with my relatives', skills)).toBeUndefined();
});

it('does not ask when nothing is close enough', async () => {
  fakeEmbedding();
  const alert = jest.spyOn(Alert, 'alert');
  expect(await approvedSkillFor('what is the weather like', [skill('trip-planner', 'Plan a trip to see family in Spain')])).toBeUndefined();
  expect(alert).not.toHaveBeenCalled();
});
