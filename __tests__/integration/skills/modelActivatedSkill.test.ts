import { installNativeBoundary } from '../../harness/nativeBoundary';

it('loads the selected enabled skill and matching reference text through the chat tool', async () => {
  installNativeBoundary({ fs: true });
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useSkills } = require('../../../src/skills/skillsStore');
  const { executeToolCall } = require('../../../src/services/tools/handlers');
  const { AVAILABLE_TOOLS } = require('../../../src/services/tools/registry');
  const { classifyTool } = require('../../../src/services/tools/toolPolicy');
  useChatStore.setState({ conversations: [{ id: 'skill-chat', agentId: null, messages: [] }], activeConversationId: 'skill-chat' } as any);
  useSkills.setState({ skills: [
    { name: 'refund-helper', description: 'Answer customers about refunds and returns.', body: 'Check the written policy before promising a refund.', userInvocable: true, needs: [], enabled: true, addedAt: 1, resources: [{ name: 'policy.md', text: '# Returns\n\nA damaged parcel refund is paid within five working days after return.' }] },
    { name: 'disabled-skill', description: 'Must stay unavailable.', body: 'Do not load this.', userInvocable: true, needs: [], enabled: false, addedAt: 2 },
  ] });

  const tool = AVAILABLE_TOOLS.find((item: { id: string }) => item.id === 'activate_skill');
  expect(tool).toBeTruthy();
  expect(classifyTool('activate_skill')).toBe('read');
  const result = await executeToolCall({ id: 'skill-1', name: 'activate_skill', arguments: { skill: 'refund-helper', request: 'damaged parcel refund timing' }, context: { conversationId: 'skill-chat' } });
  expect(result.error).toBeUndefined();
  expect(result.content).toMatch(/Check the written policy before promising a refund/);
  expect(result.content).toMatch(/within five working days/);

  const denied = await executeToolCall({ id: 'skill-2', name: 'activate_skill', arguments: { skill: 'disabled-skill' }, context: { conversationId: 'skill-chat' } });
  expect(denied.error).toMatch(/not enabled for this chat/);
});
