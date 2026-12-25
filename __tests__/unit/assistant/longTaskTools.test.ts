/** Long-task tools are listed in every chat's tool picker, always sent in Agent mode, and start background work safely. */
import { AVAILABLE_TOOLS } from '../../../src/services/tools';
import { EXTRA_TOOL_GROUPS, EXTRA_TRIGGERS } from '../../../src/services/tools/extraTools';
import { AGENT_MODE_TOOL_IDS, TOOL_GROUPS } from '../../../src/services/tools/chatTools';
import { LONG_TASK_TOOL_IDS, runLongTaskTool, runStartLongRunTool, runWriteBookTool } from '../../../src/assistant/longTaskTools';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useBookRuns } from '../../../src/book/bookRun';
import { useLongRuns } from '../../../src/longrun/store';
import { registerLongRunActions, _clearLongRunActionsForTesting } from '../../../src/longrun/serviceRefs';

const mockProjectDocuments = jest.fn();
const mockStartLongRun = jest.fn();

jest.mock('../../../src/book/bookRun', () => ({
  ...jest.requireActual('../../../src/book/bookRun'),
  runBook: jest.fn().mockResolvedValue('done'),
  pauseBook: jest.fn(),
  isBookDriving: jest.fn().mockReturnValue(false),
}));


const project = (id: string, extra: Record<string, unknown> = {}) => ({
  id, name: id, description: '', systemPrompt: '', kind: 'writing', createdAt: '', updatedAt: '', ...extra,
});

beforeEach(() => {
  useProjectStore.setState({ projects: [project('p1'), project('empty')] as never });
  useBookRuns.setState({ runs: [] } as never);
  useLongRuns.setState({ jobs: [] } as never);
  mockProjectDocuments.mockReset().mockResolvedValue([{ name: 'a.pdf', text: 'text', sourceProjectId: 'p1' }]);
  mockStartLongRun.mockReset().mockResolvedValue({ jobId: 'job-1', conversationId: 'conv-1' });
  registerLongRunActions({ projectDocuments: mockProjectDocuments, startLongRun: mockStartLongRun });
});

describe('long-task tools', () => {
  it('exist, sit in one Long tasks permission group, and are always available in Agent mode', () => {
    const ids = AVAILABLE_TOOLS.map((tool) => tool.id);
    for (const id of LONG_TASK_TOOL_IDS) {
      expect(ids).toContain(id);
      expect(AGENT_MODE_TOOL_IDS).toContain(id);
    }
    expect(EXTRA_TOOL_GROUPS.find((group) => group.id === 'longtasks')?.tools).toEqual(['write_book', 'start_long_run']);
    expect(TOOL_GROUPS.flatMap((group) => group.tools)).toEqual(expect.arrayContaining(LONG_TASK_TOOL_IDS));
    expect(EXTRA_TRIGGERS.write_book.test('write a book about a lighthouse')).toBe(true);
    expect(EXTRA_TRIGGERS.start_long_run.test('summarize all the documents in this project')).toBe(true);
  });

  it('asks for an idea or project before writing a book, and starts one in a new writing project with an idea', async () => {
    expect(await runWriteBookTool({}, {})).toMatch(/Give me the idea/);
    const result = await runWriteBookTool({ title: 'The Lighthouse', idea: 'A keeper and a storm', length: 'short' }, {});
    expect(result).toMatch(/Started the book "The Lighthouse"/);
    expect(result).toMatch(/runs in the background/);
    expect(result).toContain('Short story');
    const created = useProjectStore.getState().projects.find((p) => p.name === 'The Lighthouse');
    expect(created?.kind).toBe('writing');
    const run = useBookRuns.getState().runs[0];
    expect(run).toMatchObject({ title: 'The Lighthouse', projectId: created?.id, premise: 'A keeper and a storm', length: 'short' });
  });

  it('asks how long the story should be before starting when no length is given', async () => {
    const before = useBookRuns.getState().runs.length;
    const answer = await runWriteBookTool({ title: 'No length', idea: 'A tale' }, {});
    expect(answer).toMatch(/how long the story should be/);
    expect(answer).toContain('short story');
    expect(answer).toContain('epic');
    expect(useBookRuns.getState().runs).toHaveLength(before);
    expect(useProjectStore.getState().projects.some((p) => p.name === 'No length')).toBe(false);
  });

  it('starts a book from what was discussed in a chat outside a project, with no idea given', async () => {
    const { useChatStore } = require('../../../src/stores/chatStore');
    useChatStore.setState({ conversations: [{
      id: 'chat-1', title: 'Storm story', projectId: undefined, createdAt: '', updatedAt: '', modelId: 'm',
      messages: [
        { id: 'u1', role: 'user', content: 'A keeper and a storm.', timestamp: 1 },
        { id: 'a1', role: 'assistant', content: 'Let the lighthouse bell crack in chapter three.', timestamp: 2 },
      ],
    }] } as never);
    try {
      const result = await runWriteBookTool({ length: 'novella' }, { conversationId: 'chat-1' });
      expect(result).toMatch(/starts from what you discussed in this chat/);
      const created = useProjectStore.getState().projects.find((p) => p.name === 'Storm story');
      expect(created?.kind).toBe('writing');
      const run = useBookRuns.getState().runs[0];
      expect(run.projectId).toBe(created?.id);
      expect(run.length).toBe('novella');
      expect(run.premise).toContain('Me: A keeper and a storm.');
      expect(run.premise).toContain('Shelly: Let the lighthouse bell crack in chapter three.');
    } finally {
      useChatStore.setState({ conversations: [] } as never);
    }
  });

  it('starts a long run over the project documents and refuses protected or empty projects', async () => {
    expect(await runStartLongRunTool({}, {})).toMatch(/Say what to do/);
    expect(await runStartLongRunTool({ instruction: 'Summarize each' }, {})).toMatch(/Open this chat inside a project/);
    expect(await runStartLongRunTool({ instruction: 'Summarize each', projectId: 'missing' }, {})).toMatch(/not found/);
    expect(await runStartLongRunTool({ instruction: 'Summarize each' }, { projectId: 'p1' })).toMatch(/Started a Long run over 1 document/);
    expect(mockStartLongRun).toHaveBeenCalledWith('Summarize each', [{ name: 'a.pdf', text: 'text', sourceProjectId: 'p1' }]);
    _clearLongRunActionsForTesting();
    expect(await runStartLongRunTool({ instruction: 'Summarize each' }, { projectId: 'p1' })).toMatch(/not ready yet/);
    await expect(runLongTaskTool('unknown', {})).rejects.toThrow(/Unknown long-task tool/);
  });
});
