import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { AgentSkillsSection } from '../../../src/agents/AgentEditorPickers';
import { editorSkills } from '../../../src/agents/agentEditorData';
import { SkillSuggestions } from '../../../src/components/ChatInput/SkillSuggestions';
import { chatSkills } from '../../../src/skills/agentSkills';
import { catalogSkills } from '../../../src/skills/catalog';
import { useAgentStore } from '../../../src/stores/agentStore';
import { useSkills } from '../../../src/skills/skillsStore';

const disabled = (node: any): boolean => node.props.disabled === true || node.props.accessibilityState?.disabled === true;

const originalAgents = useAgentStore.getState().agents;

beforeEach(() => {
  useSkills.setState({ skills: [], archived: [], retention: { maxActive: 600, autoArchive: true }, lastArchiveNotice: null });
});

afterEach(() => {
  useAgentStore.setState({ agents: originalAgents });
  useSkills.setState({ skills: [], archived: [], retention: { maxActive: 600, autoArchive: true }, lastArchiveNotice: null });
});

describe('agent skills from bundled packs', () => {
  it('lets an agent picker search, assign and block pack skills', () => {
    const onChange = jest.fn();
    const screen = render(<AgentSkillsSection skills={[]} onChange={onChange} />);

    fireEvent.changeText(screen.getByTestId('agent-skill-search'), 'break-even-calc');
    expect(screen.getByTestId('agent-skill-row-break-even-calc')).toBeTruthy();
    expect(String(screen.getByTestId('agent-skill-pack-break-even-calc').props.children)).toMatch(/Bundled pack: OpenAccountant/);
    expect(disabled(screen.getByTestId('agent-skill-switch-break-even-calc'))).toBe(false);
    fireEvent(screen.getByTestId('agent-skill-switch-break-even-calc'), 'valueChange', true);
    expect(onChange).toHaveBeenCalledWith(['break-even-calc']);

    fireEvent.changeText(screen.getByTestId('agent-skill-search'), 'socialcrawl');
    expect(screen.getByTestId('agent-skill-row-socialcrawl')).toBeTruthy();
    expect(disabled(screen.getByTestId('agent-skill-switch-socialcrawl'))).toBe(true);
    fireEvent(screen.getByTestId('agent-skill-switch-socialcrawl'), 'valueChange', true);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('agent-skill-blocked-socialcrawl')).toBeTruthy();
  });

  it('shows an assigned pack skill in the picker before the person types a search', () => {
    const screen = render(<AgentSkillsSection skills={['break-even-calc']} onChange={jest.fn()} />);
    expect(screen.getByTestId('agent-skill-row-break-even-calc')).toBeTruthy();
    expect(String(screen.getByTestId('agent-skill-pack-break-even-calc').props.children)).toMatch(/OpenAccountant/);
  });

  it('resolves an assigned, uninstalled pack skill for the chat and for slash suggestions after install', () => {
    const agent = useAgentStore.getState().createAgent({
      name: 'Pack Tester', description: 'Tests bundled pack skills', systemPrompt: 'Use the assigned skill.', skills: ['break-even-calc'],
    });
    expect(useSkills.getState().skills).toEqual([]);
    const resolved = chatSkills({ agentId: agent.id }).find((skill) => skill.name === 'break-even-calc');
    expect(resolved).toBeDefined();
    expect(resolved?.enabled).toBe(true);

    // Installed pack skills appear in the composer slash suggestions.
    const installed = catalogSkills().find((skill) => skill.name === 'break-even-calc')!;
    useSkills.setState({ skills: [{ ...installed, enabled: true, addedAt: 1 }] });
    const onPick = jest.fn();
    const screen = render(<SkillSuggestions message="/break" onPick={onPick} />);
    fireEvent.press(screen.getByTestId('skill-suggestion-break-even-calc'));
    expect(onPick).toHaveBeenCalledWith('/break-even-calc ');
  });

  it('includes the pack catalog by default in editorSkills and keeps the light curated mode available', () => {
    const full = editorSkills([]);
    expect(full.library.map((skill) => skill.name)).toContain('break-even-calc');
    const light = editorSkills([], { includePacks: false });
    expect(light.library.map((skill) => skill.name)).not.toContain('break-even-calc');
    expect(light.library.map((skill) => skill.name)).toContain('summarize');
  });
});
