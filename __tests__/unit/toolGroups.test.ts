import { useProjectStore } from '../../src/stores/projectStore';
import { applyProjectScope, withGroup, groupIsOn, TOOL_GROUPS, PROJECT_TOOL_IDS, toolSections, toolsForConversation, canonicalizeToolIds } from '../../src/services/tools/chatTools';
import { AVAILABLE_TOOLS, getToolsAsOpenAISchema } from '../../src/services/tools';
import { saveGitHubToken } from '../../src/services/github/githubToken';

describe('tool permission groups', () => {
  it('only name tools that exist', () => {
    const ids = AVAILABLE_TOOLS.map((t) => t.id);
    for (const g of TOOL_GROUPS) for (const t of g.tools) expect(ids).toContain(t);
    for (const t of PROJECT_TOOL_IDS) expect(ids).toContain(t);
  });
  it('names only visible tools in a group, so its switch matches the saved list', () => {
    const visible = new Set(AVAILABLE_TOOLS.filter((t) => !t.hidden).map((t) => t.id));
    for (const g of TOOL_GROUPS) for (const t of g.tools) expect(visible.has(t)).toBe(true);
    const files = TOOL_GROUPS.find((g) => g.id === 'files')!.tools;
    expect(canonicalizeToolIds(withGroup([], files, true))).toEqual(files);
    expect(groupIsOn(files, toolsForConversation({ enabledTools: files }))).toBe(true);
  });
  it('turn a whole group on and off without touching other tools', () => {
    const files = TOOL_GROUPS.find((g) => g.id === 'files')!.tools;
    const on = withGroup(['web_search'], files, true);
    expect(groupIsOn(files, on)).toBe(true);
    expect(on).toContain('web_search');
    expect(withGroup(on, files, false)).toEqual(['web_search']);
  });
  it('lets the person enable or block model skill activation', () => {
    expect(TOOL_GROUPS.find((g) => g.id === 'skills')?.tools).toEqual(['activate_skill']);
    expect(withGroup([], ['activate_skill'], true)).toEqual(['activate_skill']);
    expect(withGroup(['activate_skill'], ['activate_skill'], false)).toEqual([]);
  });
  it('migrates legacy file capabilities to one visible document capability', () => {
    expect(canonicalizeToolIds(['web_search', 'read_file', 'write_file', 'edit_document', 'read_spreadsheet']))
      .toEqual(['web_search', 'manage_document']);
    expect(AVAILABLE_TOOLS.find((tool) => tool.id === 'manage_document')?.hidden).toBeFalsy();
    for (const id of ['read_file', 'write_file', 'open_file', 'edit_document', 'read_spreadsheet']) {
      expect(AVAILABLE_TOOLS.find((tool) => tool.id === id)?.hidden).toBe(true);
    }
    const ids = getToolsAsOpenAISchema(['read_file', 'write_file', 'manage_document']).map((tool) => tool.function.name);
    expect(ids).toEqual(['manage_document']);
  });
  it('sends legacy chat document choices as one current capability', () => {
    expect(toolsForConversation({ enabledTools: ['read_file', 'write_file', 'web_search'] })).toEqual(['manage_document', 'web_search']);
  });
  it('keeps study, maths and project-document tools out of regular chats', () => {
    const all = ['web_search', 'study_math', 'science_data', 'study_helpers', 'update_project_document', 'search_knowledge_base', 'practice_clients'];
    expect(applyProjectScope(all, false)).toEqual(['web_search', 'practice_clients']);
  });
  it('gives a project chat only the project tools of its own kind, with nothing to switch on', () => {
    const school = applyProjectScope(['web_search'], true, 'school');
    for (const t of ['study_math', 'science_data', 'study_helpers', 'update_project_document', 'search_knowledge_base']) expect(school).toContain(t);
    expect(school).not.toContain('case_status');
    expect(school).not.toContain('check_continuity');
    expect(new Set(school).size).toBe(school.length);

    const therapy = applyProjectScope(['web_search', 'study_math', 'case_status'], true, 'therapy');
    expect(therapy).toEqual(expect.arrayContaining(['update_project_document', 'search_knowledge_base']));
    for (const t of ['study_math', 'science_data', 'case_status', 'check_continuity', 'add_source']) expect(therapy).not.toContain(t);
    expect(applyProjectScope([], true, 'writing')).toContain('check_continuity');
    expect(applyProjectScope([], true, 'work')).toContain('case_status');
  });
  it('applies to the tools a turn is sent with', () => {
    useProjectStore.setState({ projects: [{ id: 'p1', name: 'Maths', kind: 'school' }, { id: 'p2', name: 'Therapy', kind: 'therapy' }, { id: 'p3', name: 'My practice', kind: 'business' }] as never });
    const tools = ['web_search', 'study_math', 'practice_clients'];
    expect(toolsForConversation({ enabledTools: tools })).toEqual(['web_search', 'practice_clients']);
    expect(toolsForConversation({ enabledTools: tools, projectId: 'p1' })).toContain('study_math');
    expect(toolsForConversation({ enabledTools: [], projectId: 'p1' })).toEqual([]);
    expect(toolsForConversation({ enabledTools: tools, projectId: 'p2' })).not.toContain('study_math');
    expect(toolsForConversation({ enabledTools: ['web_search', 'study_math', 'search_knowledge_base'], projectId: 'p1', isPrivate: true })).toEqual(['web_search']);
    expect(toolsForConversation({ projectId: 'p3' })).toContain('practice_clients');
    expect(toolsForConversation({ projectId: 'p1' })).not.toContain('practice_clients');
    expect(toolsForConversation({ enabledTools: ['practice_clients'] })).toContain('practice_clients');
  });
  it('gives a project linked to a GitHub repo the GitHub tools only while a token is saved, and no other project', async () => {
    useProjectStore.setState({ projects: [
      { id: 'g1', name: 'octo/hello', kind: 'general', githubRepo: 'octo/hello' },
      { id: 'p4', name: 'Plain', kind: 'general' },
    ] as never });
    await saveGitHubToken('');
    try {
      // No token: the GitHub tools stay off even when the project names a repo.
      expect(toolsForConversation({ enabledTools: [], projectId: 'g1' })).not.toContain('github_read');
      await saveGitHubToken('github-token');
      const repo = toolsForConversation({ enabledTools: [], projectId: 'g1' });
      for (const t of ['github_repos', 'github_list', 'github_read', 'github_write', 'github_download', 'github_pull', 'github_upload', 'github_publish', 'github_merge_pr', 'github_run_workflow']) expect(repo).toContain(t);
      expect(toolsForConversation({ enabledTools: ['github_read'], projectId: 'p4' })).not.toContain('github_list');
      expect(toolsForConversation({ enabledTools: ['github_read'], projectId: 'g1', isPrivate: true })).not.toContain('github_list');
    } finally {
      await saveGitHubToken('');
    }
  });
  it('hides device-wide persistent role tasks from session-only chats', () => {
    const privateTools = toolsForConversation({
      isPrivate: true,
      enabledTools: ['calculator', 'start_role', 'role_status', 'answer_role', 'stop_role', 'needs_person'],
    });
    expect(privateTools).toEqual(['calculator']);
  });
  it('shows only groups that have at least one tool offered on this build or screen', () => {
    const shown = AVAILABLE_TOOLS.filter((t) => !t.hidden && t.id !== 'run_shell' && t.id !== 'query_database' && t.id !== 'git_pull_request');
    const sections = toolSections(shown);
    expect(sections.find((s) => s.id === 'computer')).toBeUndefined();
    const ids = sections.flatMap((s) => s.tools.map((t) => t.id));
    expect(ids).toContain('manage_document');
    expect(ids).not.toContain('read_file');
  });
});
