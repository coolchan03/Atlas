/** Audit 12: a curated skill and a pack version with the same plain name stay separate and resolve after restart. */
import { useAgentStore } from '../../../src/stores/agentStore';
import { useSkills } from '../../../src/skills/skillsStore';
import { chatSkills, findChatSkill } from '../../../src/skills/agentSkills';
import { catalogEntry, findCatalogSkill } from '../../../src/skills/catalog';
import { DEFAULT_SKILL_RETENTION } from '../../../src/skills/skillsRetention';

const originalAgents = useAgentStore.getState().agents;

beforeEach(() => {
  useAgentStore.setState({ agents: originalAgents });
  useSkills.setState({ skills: [], archived: [], retention: DEFAULT_SKILL_RETENTION, lastArchiveNotice: null });
});

afterEach(() => {
  useAgentStore.setState({ agents: originalAgents });
  useSkills.setState({ skills: [], archived: [], retention: DEFAULT_SKILL_RETENTION, lastArchiveNotice: null });
});

describe('qualified pack versions across the skill stores', () => {
  it('keeps an installed curated skill and an installed pack version apart', () => {
    const curated = findCatalogSkill('lead-finder')!;
    const pack = catalogEntry('lead-finder/lead-finder')!;
    expect(pack.pack?.id).toBe('lead-finder');
    expect(pack.skill.body).not.toBe(curated.body);

    useSkills.getState().add(curated);
    useSkills.getState().add(pack.skill);
    const stored = useSkills.getState().skills;
    expect(stored.map((s) => s.name).sort()).toEqual(['lead-finder', 'lead-finder/lead-finder']);
    expect(stored.find((s) => s.name === 'lead-finder')?.body).toBe(curated.body);
    expect(stored.find((s) => s.name === 'lead-finder/lead-finder')?.body).toBe(pack.skill.body);

    expect(findChatSkill(null, 'lead-finder')?.body).toBe(curated.body);
    expect(findChatSkill(null, '/lead-finder/lead-finder')?.body).toBe(pack.skill.body);
  });

  it('resolves an agent-assigned qualified pack version to that version after a simulated restart', () => {
    const curated = findCatalogSkill('lead-finder')!;
    const pack = catalogEntry('lead-finder/lead-finder')!;
    useSkills.getState().add(curated);
    const agent = useAgentStore.getState().createAgent({
      name: 'Pack Agent', description: 'Finds leads with the pack skill.', systemPrompt: 'Use the assigned skill.', skills: ['lead-finder/lead-finder'],
    });

    const before = chatSkills({ agentId: agent.id });
    expect(before.find((s) => s.name === 'lead-finder')?.body).toBe(curated.body);
    expect(before.find((s) => s.name === 'lead-finder/lead-finder')?.body).toBe(pack.skill.body);
    expect(findChatSkill({ agentId: agent.id }, 'lead-finder/lead-finder')?.body).toBe(pack.skill.body);

    const savedAgents = useAgentStore.getState().agents;
    const savedSkills = useSkills.getState().skills;
    jest.isolateModules(() => {
      const freshAgents = require('../../../src/stores/agentStore').useAgentStore;
      freshAgents.setState({ agents: savedAgents });
      const freshSkills = require('../../../src/skills/skillsStore').useSkills;
      freshSkills.setState({ skills: savedSkills });
      const fresh = require('../../../src/skills/agentSkills') as typeof import('../../../src/skills/agentSkills');
      const resolved = fresh.chatSkills({ agentId: agent.id });
      expect(resolved.find((s: { name: string }) => s.name === 'lead-finder/lead-finder')?.body).toBe(pack.skill.body);
      expect(resolved.find((s: { name: string }) => s.name === 'lead-finder')?.body).toBe(curated.body);
      expect(fresh.findChatSkill({ agentId: agent.id }, 'lead-finder/lead-finder')?.body).toBe(pack.skill.body);
    });
  });
});
