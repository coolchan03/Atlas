/** New overnight step actions: prompt keeps a chat, continue-chat appends to the chosen chat, social schedule saves to a project or chat. */
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';
import { useAppStore } from '../../src/stores/appStore';

const mockAskModel = jest.fn();
jest.mock('../../src/study/engine', () => ({ askModel: (...args: unknown[]) => mockAskModel(...args) }));
const mockEnsureTextModel = jest.fn(async (..._args: unknown[]) => undefined as void);
const mockForceLoadTextModel = jest.fn(async (..._args: unknown[]) => undefined as void);
jest.mock('../../src/atlasTools/models', () => ({
  ensureTextModel: (...args: unknown[]) => mockEnsureTextModel(...args),
  forceLoadTextModel: (...args: unknown[]) => mockForceLoadTextModel(...args),
}));
const savedNotes: Array<{ projectId: string; name: string; text: string; mode: string }> = [];
jest.mock('../../src/services/rag', () => ({
  ragService: { saveProjectNote: jest.fn(async (p: { projectId: string; name: string; text: string; mode: string }) => { savedNotes.push(p); return 1; }) },
}));

import { overnightActions, prepareOvernightModel, scheduleStartDate, socialScheduleRequest, stripThinkTags } from '../../src/overnight/actions';
import type { OvernightStep } from '../../src/overnight/overnight';

const chatConversation = {
  id: 'chat-1', title: 'Bakery launch', modelId: 'local', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  messages: [
    { id: 'm1', role: 'user' as const, content: 'We sell bread and pastries.', timestamp: 1 },
    { id: 'm2', role: 'assistant' as const, content: 'Who is your main customer?', timestamp: 2 },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  savedNotes.length = 0;
  mockAskModel.mockResolvedValue('A short, useful answer.');
  useChatStore.setState({ conversations: [], activeConversationId: null });
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Bakery' } as never] });
  useAppStore.setState({ downloadedModels: [], activeModelId: null } as never);
});

test('a prompt step runs the AI task and saves the question and answer in a new chat, without changing the open chat', async () => {
  useChatStore.setState({ conversations: [chatConversation as never], activeConversationId: 'chat-1' });

  const step: OvernightStep = { id: 'prompt-1', kind: 'prompt', label: 'AI task: Draft note', name: 'Draft note', instructions: 'Write a short note about the menu.' };
  const note = await overnightActions.prompt!(step);

  expect(note).toMatch(/saved in the chat/i);
  expect(mockAskModel).toHaveBeenCalledWith(expect.stringMatching(/overnight task/i), expect.stringContaining('Write a short note about the menu.'));
  expect(useChatStore.getState().activeConversationId).toBe('chat-1');
  const created = useChatStore.getState().conversations.find((c) => c.id !== 'chat-1');
  expect(created?.messages.map((m) => [m.role, m.content])).toEqual([
    ['user', 'Write a short note about the menu.'],
    ['assistant', 'A short, useful answer.'],
  ]);
});

test('a continue-chat step uses the conversation history and adds the follow-up and answer to that chat', async () => {
  useChatStore.setState({ conversations: [chatConversation as never], activeConversationId: null });
  mockAskModel.mockResolvedValue('Next, set a launch date and three teaser posts.');

  const step: OvernightStep = { id: 'chat-1', kind: 'chat', label: 'Continue chat: Bakery launch', conversationId: 'chat-1', instruction: 'Continue with the launch plan.' };
  const note = await overnightActions.chat!(step);

  expect(note).toContain('Bakery launch');
  const [system, user] = mockAskModel.mock.calls[0] as [string, string];
  expect(system).toMatch(/continuing an existing chat/i);
  expect(user).toContain('User: We sell bread and pastries.');
  expect(user).toContain('Assistant: Who is your main customer?');
  expect(user).toContain('Continue with the launch plan.');
  const chat = useChatStore.getState().conversations.find((c) => c.id === 'chat-1')!;
  expect(chat.messages.map((m) => [m.role, m.content]).slice(-2)).toEqual([
    ['user', 'Continue with the launch plan.'],
    ['assistant', 'Next, set a launch date and three teaser posts.'],
  ]);
});

test('a continue-chat step fails clearly when the chat is gone', async () => {
  const step: OvernightStep = { id: 'chat-x', kind: 'chat', label: 'Continue chat', conversationId: 'gone', instruction: 'Keep going.' };
  await expect(overnightActions.chat!(step)).rejects.toThrow(/no longer exists/i);
  expect(mockAskModel).not.toHaveBeenCalled();
});

test('a social schedule step uses the posting-time guide and saves a project document when a project is chosen', async () => {
  mockAskModel.mockResolvedValue('| Date | Day | Platform |\n| 2026-04-06 | Monday | Instagram |');
  const step: OvernightStep = {
    id: 'social-1', kind: 'social', label: 'Social media schedule: April plan', name: 'April plan',
    brief: 'Promote the bakery spring menu', platforms: 'Instagram, Facebook', weeks: 2, projectId: 'p1',
  };

  const note = await overnightActions.social!(step);

  expect(note).toMatch(/project document "April plan"/);
  const [, user] = mockAskModel.mock.calls[0] as [string, string];
  expect(user).toMatch(/2-week social media posting schedule/);
  expect(user).toMatch(/Instagram: Tuesday to Thursday, and Saturday; best times 11:00-13:00/);
  expect(user).toMatch(/Facebook: Tuesday to Thursday/);
  expect(user).toContain('Promote the bakery spring menu');
  expect(savedNotes).toHaveLength(1);
  expect(savedNotes[0]).toMatchObject({ projectId: 'p1', name: 'April plan', mode: 'replace' });
  expect(savedNotes[0].text).toContain('# April plan');
  expect(savedNotes[0].text).toContain('2026-04-06');
});

test('a social schedule without a project is saved as a chat, and a deleted project falls back to a chat', async () => {
  mockAskModel.mockResolvedValue('| Date | Day | Platform |\n| 2026-04-06 | Monday | Instagram |');
  const step: OvernightStep = {
    id: 'social-2', kind: 'social', label: 'Social media schedule: Launch', name: 'Launch',
    brief: 'Announce the new menu', projectId: 'deleted-project',
  };

  const note = await overnightActions.social!(step);

  expect(note).toMatch(/saved in the chat/i);
  expect(savedNotes).toHaveLength(0);
  const chat = useChatStore.getState().conversations[0];
  expect(chat.title).toContain('Launch');
  expect(chat.messages[1].content).toContain('| Date | Day | Platform |');
});

test('thinking remnants are stripped from answers and the schedule starts on a Monday', () => {
  expect(stripThinkTags('<think>hidden chain</think>\nVisible answer')).toBe('Visible answer');
  expect(stripThinkTags('Visible answer </think>')).toBe('Visible answer');
  // 2026-04-01 is a Wednesday; the next Monday is 2026-04-06.
  expect(scheduleStartDate(new Date(2026, 3, 1))).toBe('2026-04-06');
  expect(scheduleStartDate(new Date(2026, 3, 6))).toBe('2026-04-06');
  const request = socialScheduleRequest({ id: 's', kind: 'social', label: '', name: 'Plan', brief: 'Sell bread' }, new Date(2026, 3, 1));
  expect(request).toContain('4-week');
  expect(request).toContain('2026-04-06');
  expect(request).toContain('LinkedIn');
});

test('model preload skips an empty local library, loads a downloaded model, and reports a clear error after retries', async () => {
  await expect(prepareOvernightModel({ attempts: 1, delayMs: 0 })).resolves.toBeUndefined();
  expect(mockEnsureTextModel).not.toHaveBeenCalled();

  useAppStore.setState({ downloadedModels: [{ id: 'm1', name: 'Local' } as never], activeModelId: 'm1' } as never);
  await expect(prepareOvernightModel({ attempts: 1, delayMs: 0 })).resolves.toBeUndefined();
  expect(mockEnsureTextModel).toHaveBeenCalledTimes(1);

  mockEnsureTextModel.mockRejectedValue(new Error('Not enough memory'));
  mockForceLoadTextModel.mockRejectedValue(new Error('Still not enough memory'));
  await expect(prepareOvernightModel({ attempts: 2, delayMs: 0 })).rejects.toThrow(/could not be loaded after 2 attempts.*Still not enough memory/i);
  expect(mockEnsureTextModel).toHaveBeenCalledTimes(3);
  expect(mockForceLoadTextModel).toHaveBeenCalledTimes(1);
});
