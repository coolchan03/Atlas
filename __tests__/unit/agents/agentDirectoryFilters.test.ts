/** Gallery filters and directory sections (blueprint addendum C01). */
import { AGENT_FILTERS, agentMatchesFilter, directorySections, filterDirectoryAgents } from '../../../src/agents/agentDirectory';

const a = (id: string, name: string, extra: object = {}) => ({ id, name, description: `${name} helps`, systemPrompt: '', ...extra }) as any;

describe('agent gallery filters', () => {
  const agents = [
    a('atlas', 'Atlas'),
    a('phone-assistant', 'Shelly'),
    a('coder', 'Coder', { favorite: true }),
    a('writer', 'Writer', { hidden: true }),
    a('friend', 'Friend', { kind: 'pal', favorite: true }),
    a('mine', 'My helper', { description: 'Sorts the daily notes' }),
  ];

  it('lists the requested filter chips in order', () => {
    expect(AGENT_FILTERS.map((f) => f.id)).toEqual(['all', 'agents', 'specialists', 'pals', 'favorites', 'builtin', 'custom']);
    expect(AGENT_FILTERS.map((f) => f.label)).toEqual(['All', 'Agents', 'Specialists', 'Pals', 'Favorites', 'Built-in', 'Custom']);
  });

  it('matches each role, favorite and built-in or custom agent', () => {
    expect(agentMatchesFilter(agents[1], 'agents')).toBe(true);
    expect(agentMatchesFilter(agents[3], 'agents')).toBe(false);
    expect(agentMatchesFilter(agents[3], 'specialists')).toBe(true);
    expect(agentMatchesFilter(agents[4], 'pals')).toBe(true);
    expect(agentMatchesFilter(agents[2], 'favorites')).toBe(true);
    expect(agentMatchesFilter(agents[5], 'favorites')).toBe(false);
    expect(agentMatchesFilter(agents[1], 'builtin')).toBe(true);
    expect(agentMatchesFilter(agents[5], 'builtin')).toBe(false);
    expect(agentMatchesFilter(agents[5], 'custom')).toBe(true);
  });

  it('filters out Atlas because Atlas has its own card, and combines search with a filter', () => {
    expect(filterDirectoryAgents(agents, '', 'all').map((x) => x.id)).not.toContain('atlas');
    expect(filterDirectoryAgents(agents, '', 'agents').map((x) => x.id)).toEqual(['coder', 'mine', 'phone-assistant']);
    expect(filterDirectoryAgents(agents, 'sorts', 'custom').map((x) => x.id)).toEqual(['mine']);
    expect(directorySections(agents, '', 'specialists').map((s) => s.id)).toEqual(['specialists']);
    expect(directorySections(agents, '', 'pals').flatMap((s) => s.agents.map((x) => x.id))).toEqual(['friend']);
    expect(directorySections(agents, '', 'favorites').flatMap((s) => s.agents.map((x) => x.id))).toEqual(['coder', 'friend']);
    expect(directorySections(agents, 'zzz', 'all')).toEqual([]);
    expect(directorySections(agents, '', 'all').map((s) => s.id)).toEqual(['agents', 'specialists', 'pals']);
  });
});
