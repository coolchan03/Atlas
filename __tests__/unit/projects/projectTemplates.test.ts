/** The project templates the plan asks for (Business, Accounting, Coding, Research, General) reuse agents, skills and tools that already exist. */
import { PROJECT_TYPES, isStarterAgent, projectType } from '../../../src/projects/projectTypes';
import { SKILL_LIBRARY } from '../../../src/skills/library';
import { useAgentStore } from '../../../src/stores/agentStore';
import { PROJECT_KIND_TOOLS, projectToolIdsFor, toolsForConversation } from '../../../src/services/tools/chatTools';
import { useProjectStore } from '../../../src/stores/projectStore';
import { isHiddenAgent } from '../../../src/stores/agentStore';
import { setupFilesFor } from '../../../src/projects/setupFiles';
import { styleForKind } from '../../../src/projects/projectSetupWriter';

describe('project templates', () => {
  it('offers Business, Accounting, Coding, Research and General', () => {
    expect(PROJECT_TYPES.map((t) => t.id)).toEqual(expect.arrayContaining(['general', 'business', 'accounting', 'coding', 'research']));
  });

  it('gives a Business project a start for each role: CEO, CFO, HR, marketing, compliance and sales', () => {
    expect(projectType('business').starts.map((s) => s.label)).toEqual(expect.arrayContaining(['Business roundtable', 'CEO priorities', 'CFO review', 'People and hiring', 'Marketing plan', 'Compliance check', 'Sales pipeline']));
  });

  it('gives a Writing project quick starts for a book', () => {
    expect(projectType('writing').starts.map((s) => s.label)).toEqual(['Plan my book', 'Write chapter 1', 'Check story bible']);
  });

  it('names only agents and library skills that exist', () => {
    const library = new Set(SKILL_LIBRARY.map((s) => s.name));
    for (const t of PROJECT_TYPES) {
      if (t.agentId) expect(useAgentStore.getState().getAgent(t.agentId)).toBeTruthy();
      for (const name of t.skills ?? []) expect(library.has(name)).toBe(true);
    }
    expect(projectType('accounting').agentId).toBe('accountant');
    expect(projectType('coding').agentId).toBe('coder');
  });

  it('gives each kind a tool list made only of tools the app already has', () => {
    expect(Object.keys(PROJECT_KIND_TOOLS)).toEqual(expect.arrayContaining(PROJECT_TYPES.map((t) => t.id)));
    expect(projectToolIdsFor('accounting')).toContain('statement_to_csv');
    expect(projectToolIdsFor('research')).toEqual(expect.arrayContaining(['source_updates', 'add_source']));
    expect(projectToolIdsFor('business')).toContain('practice_clients');
    expect(projectToolIdsFor('coding')).not.toContain('practice_clients');
  });

  it('starts Accounting and Research projects with their notes files, and Coding with none', () => {
    expect(styleForKind('accounting')).toBe('accounting');
    expect(styleForKind('research')).toBe('research');
    expect(styleForKind('coding')).toBe('general');
    expect(setupFilesFor('accounting').map((f) => f.name)).toEqual(['Bookkeeping notes.md']);
    expect(setupFilesFor('research').map((f) => f.name)).toEqual(['Research notes.md']);
    expect(setupFilesFor('general')).toEqual([]);
  });

  it('treats no agent or a template\'s own agent as replaceable, and the person\'s pick as theirs', () => {
    expect(isStarterAgent(undefined)).toBe(true);
    expect(isStarterAgent('')).toBe(true);
    expect(isStarterAgent('accountant')).toBe(true);
    expect(isStarterAgent('writer')).toBe(false);
  });

  it('keeps specialist tools and agents out of sight until a project or the person picks them', () => {
    useProjectStore.setState({ projects: [{ id: 'books', name: 'Books', kind: 'accounting' }, { id: 'notes', name: 'Notes', kind: 'general' }] as never });
    expect(toolsForConversation({}, [])).toEqual([]);
    expect(toolsForConversation({ projectId: 'books' })).toContain('statement_to_csv');
    expect(toolsForConversation({ projectId: 'notes' })).not.toContain('statement_to_csv');
    expect(isHiddenAgent(useAgentStore.getState().getAgent('accountant')!)).toBe(true);
  });
});
