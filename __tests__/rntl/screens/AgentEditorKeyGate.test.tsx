/**
 * Agent editor key gates: keyed tools and blocked skills stay off until setup exists, with real get-key links.
 * Group switches add only ready tools; Skills copy separates thinking guidance from tools.
 */
import React from 'react';
import { Linking, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

import { AgentSkillsSection, AgentToolsSection } from '../../../src/agents/AgentEditorPickers';
import { AgentCard } from '../../../src/agents/AgentCard';
import { useAgentStore } from '../../../src/stores/agentStore';
import { useSkills } from '../../../src/skills/skillsStore';
import { useXSearchSettings } from '../../../src/services/tools/xSearch';
import { saveGitHubToken } from '../../../src/services/github/githubToken';

let openURL: jest.SpyInstance;
const disabled = (node: any): boolean => node.props.disabled === true || node.props.accessibilityState?.disabled === true;

beforeEach(async () => {
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  useXSearchSettings.setState({ apiKey: '', keyStatus: 'idle', keyError: null });
  await saveGitHubToken('');
  useSkills.setState({ skills: [] });
});

afterEach(() => {
  openURL.mockRestore();
});

afterAll(async () => {
  await saveGitHubToken('');
  useXSearchSettings.setState({ apiKey: '' });
  useSkills.setState({ skills: [] });
});

it('blocks x_search and GitHub tools without keys, links to the key pages, and allows them after saving', async () => {
  const onChange = jest.fn();
  function Harness() {
    const [tools, setTools] = React.useState<string[]>([]);
    return <AgentToolsSection tools={tools} onChange={(next) => { setTools(next); onChange(next); }} />;
  }
  const screen = render(<Harness />);
  expect(screen.getByText(/Tools add outside abilities/)).toBeTruthy();

  fireEvent.changeText(screen.getByTestId('agent-tool-search'), 'x_search');
  expect(screen.getByTestId('agent-tool-key-needed-x_search')).toBeTruthy();
  expect(disabled(screen.getByTestId('agent-tool-switch-x_search'))).toBe(true);
  fireEvent(screen.getByTestId('agent-tool-switch-x_search'), 'valueChange', true);
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('agent-tool-key-link-x_search'));
  expect(openURL).toHaveBeenCalledWith('https://console.x.ai');

  fireEvent.changeText(screen.getByTestId('agent-tool-search'), 'github_read');
  expect(screen.getByTestId('agent-tool-key-needed-github_read')).toBeTruthy();
  expect(disabled(screen.getByTestId('agent-tool-switch-github_read'))).toBe(true);
  fireEvent.press(screen.getByTestId('agent-tool-key-link-github_read'));
  expect(openURL).toHaveBeenLastCalledWith('https://github.com/settings/tokens');

  await act(async () => {
    useXSearchSettings.setState({ apiKey: 'xai-key' });
    await saveGitHubToken('github-token');
  });
  fireEvent.changeText(screen.getByTestId('agent-tool-search'), 'x_search');
  expect(disabled(screen.getByTestId('agent-tool-switch-x_search'))).toBe(false);
  fireEvent(screen.getByTestId('agent-tool-switch-x_search'), 'valueChange', true);
  expect(onChange).toHaveBeenCalledWith(['x_search']);

  fireEvent.changeText(screen.getByTestId('agent-tool-search'), 'github_read');
  fireEvent(screen.getByTestId('agent-tool-switch-github_read'), 'valueChange', true);
  expect(onChange).toHaveBeenLastCalledWith(['x_search', 'github_read']);
});

it('turns on only ready tools from a mixed group', () => {
  const onChange = jest.fn();
  const screen = render(<AgentToolsSection tools={[]} onChange={onChange} />);
  const groupSwitch = screen.getByTestId('agent-tool-group-switch-facts');
  fireEvent(groupSwitch, 'valueChange', true);
  const added = onChange.mock.calls[0][0] as string[];
  expect(added).toContain('web_search');
  expect(added).toContain('calculator');
  expect(added).not.toContain('x_search');
  expect(screen.getByTestId('agent-tool-key-needed-x_search')).toBeTruthy();
});

it('keeps a skill that needs an API key switched off and offers its get-key link', () => {
  useSkills.setState({
    skills: [{
      name: 'needs-key', description: 'Uses Exa to search', body: 'Use the API.', userInvocable: true,
      needs: [], requiresSecrets: ['EXA_API_KEY'], enabled: false, addedAt: 1,
    }],
  });
  const onChange = jest.fn();
  const screen = render(<AgentSkillsSection skills={[]} onChange={onChange} />);
  expect(screen.getByText(/Skills change how the model thinks and writes/)).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('agent-skill-search'), 'needs-key');
  expect(screen.getByTestId('agent-skill-blocked-needs-key')).toBeTruthy();
  expect(disabled(screen.getByTestId('agent-skill-switch-needs-key'))).toBe(true);
  fireEvent(screen.getByTestId('agent-skill-switch-needs-key'), 'valueChange', true);
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('agent-skill-key-link-needs-key'));
  expect(openURL).toHaveBeenCalledWith('https://dashboard.exa.ai');
});

it('gives agent card actions and favourite a 48dp target and a clear label', () => {
  const agent = useAgentStore.getState().agents.find((item) => item.id === 'coder')!;
  const onChat = jest.fn();
  const onSettings = jest.fn();
  const onFavorite = jest.fn();
  const screen = render(
    <AgentCard agent={agent} active={false} onChat={onChat} onSettings={onSettings} onToggleFavorite={onFavorite} onSetActive={jest.fn()} />,
  );
  const favorite = StyleSheet.flatten(screen.getByTestId('agent-favorite-coder').props.style);
  expect(favorite.width).toBeGreaterThanOrEqual(48);
  expect(favorite.height).toBeGreaterThanOrEqual(48);
  expect(screen.getByTestId('agent-favorite-coder').props.accessibilityLabel).toMatch(/favorites/);
  const chat = StyleSheet.flatten(screen.getByTestId('agent-chat-coder').props.style);
  expect(chat.minHeight).toBeGreaterThanOrEqual(48);
  expect(chat.minWidth).toBeGreaterThanOrEqual(48);
  expect(screen.getByTestId('agent-chat-coder').props.accessibilityLabel).toBe('Chat');
  const active = StyleSheet.flatten(screen.getByTestId('agent-active-coder').props.style);
  expect(active.minHeight).toBeGreaterThanOrEqual(48);
  fireEvent.press(screen.getByTestId('agent-favorite-coder'));
  expect(onFavorite).toHaveBeenCalledTimes(1);
});
