/**
 * A kind of project brings its own library skills: a chat in an Accounting, Coding or Research project can load them with
 * activate_skill and work_in_steps without the person installing each one, and a private chat or a general project cannot.
 * Both tools and the prompt use the same lookup, so a skill the prompt offers is always one the tools can load.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

function setup() {
  installNativeBoundary({ fs: true });
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useSkills } = require('../../../src/skills/skillsStore');
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { executeToolCall } = require('../../../src/services/tools/handlers');
  const { chatSkillNames } = require('../../../src/skills/agentSkills');
  require('../../../src/stores/appStore').useAppStore.setState({ activeModelId: 'test-model' });
  useSkills.setState({ skills: [] });
  const coding = useProjectStore.getState().createProject({ name: 'App', description: '', systemPrompt: '', kind: 'coding' });
  const general = useProjectStore.getState().createProject({ name: 'Notes', description: '', systemPrompt: '' });
  useChatStore.setState({ conversations: [
    { id: 'in-coding', agentId: null, projectId: coding.id, messages: [] },
    { id: 'private-in-coding', agentId: null, projectId: coding.id, isPrivate: true, messages: [] },
    { id: 'in-general', agentId: null, projectId: general.id, messages: [] },
  ], activeConversationId: 'in-coding' } as any);
  return { executeToolCall, chatSkillNames, chats: useChatStore.getState().conversations };
}

it('loads a Coding project\'s own library skill with activate_skill, and only in that project', async () => {
  const { executeToolCall, chatSkillNames, chats } = setup();
  expect(chatSkillNames(chats[0])).toEqual(expect.arrayContaining(['debug-code', 'review', 'test']));
  expect(chatSkillNames(chats[1])).toEqual([]);

  const loaded = await executeToolCall({ id: 'a1', name: 'activate_skill', arguments: { skill: '/Debug-Code', request: 'it crashes' }, context: { conversationId: 'in-coding' } });
  expect(loaded.error).toBeUndefined();
  expect(loaded.content).toMatch(/get the exact error message/);

  const elsewhere = await executeToolCall({ id: 'a2', name: 'activate_skill', arguments: { skill: 'debug-code' }, context: { conversationId: 'in-general' } });
  expect(elsewhere.error).toMatch(/not enabled for this chat/);
  const privately = await executeToolCall({ id: 'a3', name: 'activate_skill', arguments: { skill: 'debug-code' }, context: { conversationId: 'private-in-coding' } });
  expect(privately.error).toMatch(/not enabled for this chat/);
});

it('finds the same project skill for work_in_steps that activate_skill finds', async () => {
  const { executeToolCall } = setup();
  // Found (the library skill is one paragraph, so it is not written as steps) instead of "there is no skill called".
  const inProject = await executeToolCall({ id: 'w1', name: 'work_in_steps', arguments: { job: 'fix the crash', skill: 'debug-code' }, context: { conversationId: 'in-coding' } });
  expect(inProject.error).toMatch(/not written as steps/);
  const outside = await executeToolCall({ id: 'w2', name: 'work_in_steps', arguments: { job: 'fix the crash', skill: 'debug-code' }, context: { conversationId: 'in-general' } });
  expect(outside.error).toMatch(/no skill called "debug-code"/);
});

it('gives an agent\'s own library skill to work_in_steps as well as to activate_skill', async () => {
  const { executeToolCall } = setup();
  const { useChatStore } = require('../../../src/stores/chatStore');
  useChatStore.setState({ conversations: [{ id: 'books', agentId: 'accountant', messages: [] }], activeConversationId: 'books' } as any);
  const steps = await executeToolCall({ id: 'w3', name: 'work_in_steps', arguments: { job: 'my statement', skill: 'bank-statement-to-csv' }, context: { conversationId: 'books' } });
  expect(steps.error).not.toMatch(/no skill called/);
  const loaded = await executeToolCall({ id: 'a4', name: 'activate_skill', arguments: { skill: 'bank-statement-to-csv' }, context: { conversationId: 'books' } });
  expect(loaded.error).toBeUndefined();
});
